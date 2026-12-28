const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const isWin = process.platform === 'win32';
const sdkRoot =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  (isWin ? path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk') : path.join(os.homedir(), 'Android', 'Sdk'));
const commandLineToolsVersion = '14742923';
const systemImage = 'system-images;android-35;google_apis;x86_64';
const abi = 'google_apis/x86_64';
const avdName = 'airplain-headless-ci';
const emulatorPort = 5554;
const serial = `emulator-${emulatorPort}`;
const workspace = path.join(__dirname, '..');
const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'airplain-headless-'));
const avdHome = path.join(temporaryRoot, 'avd');
const emulatorLogPath = path.join(temporaryRoot, 'emulator.log');
let javaHome;
let emulatorProcess;

function executable(relativePath) {
  return path.join(sdkRoot, relativePath);
}

function commandName(baseName) {
  return isWin ? `${baseName}.bat` : baseName;
}

function findJavaHome() {
  const candidates = [
    process.env.AIRPLAIN_JAVA_HOME,
    process.env.JAVA_HOME,
    path.join(os.homedir(), '.gradle', 'jdks'),
  ];
  if (isWin && process.env.ProgramFiles) {
    candidates.push(path.join(process.env.ProgramFiles, 'Eclipse Adoptium'));
  }

  const resolved = [];
  candidates.forEach((candidate) => {
    if (!candidate || !fs.existsSync(candidate)) {
      return;
    }
    const stat = fs.statSync(candidate);
    if (stat.isDirectory() && path.basename(candidate).toLowerCase() === 'jdks') {
      fs.readdirSync(candidate).forEach((name) => resolved.push(path.join(candidate, name)));
    } else if (stat.isDirectory() && path.basename(candidate).toLowerCase().endsWith('adoptium')) {
      fs.readdirSync(candidate).forEach((name) => resolved.push(path.join(candidate, name)));
    } else {
      resolved.push(candidate);
    }
  });

  return resolved.find((candidate) => {
    const java = path.join(candidate, 'bin', isWin ? 'java.exe' : 'java');
    if (!fs.existsSync(java)) {
      return false;
    }
    const result = spawnSync(java, ['-version'], { encoding: 'utf8' });
    return /version "21\./.test(`${result.stdout || ''}\n${result.stderr || ''}`);
  });
}

function findCommandLineTool(baseName) {
  const candidates = [
    executable(path.join('cmdline-tools', 'latest', 'bin', commandName(baseName))),
    executable(path.join('cmdline-tools', 'tools', 'bin', commandName(baseName))),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: workspace,
    encoding: 'utf8',
    env: {
      ...process.env,
      ANDROID_AVD_HOME: avdHome,
      ANDROID_HOME: sdkRoot,
      ANDROID_SDK_ROOT: sdkRoot,
      JAVA_HOME: javaHome || process.env.JAVA_HOME,
      PATH: javaHome
        ? `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`
        : process.env.PATH,
      ...options.env,
    },
    input: options.input,
    shell: false,
    stdio: options.capture ? 'pipe' : 'inherit',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} ${args.join(' ')} failed with exit code ${result.status}\n${result.stderr || ''}`,
    );
  }
  return result.stdout?.trim() || '';
}

function runShellBatch(command, args, options = {}) {
  if (!isWin || !['.bat', '.cmd'].includes(path.extname(command).toLowerCase())) {
    return run(command, args, options);
  }
  return run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command, ...args], options);
}

function installCommandLineTools() {
  const existing = findCommandLineTool('sdkmanager');
  if (existing) {
    return;
  }

  const platform = process.platform;
  const archiveName =
    platform === 'win32'
      ? `commandlinetools-win-${commandLineToolsVersion}_latest.zip`
      : platform === 'darwin'
        ? `commandlinetools-mac-${commandLineToolsVersion}_latest.zip`
        : `commandlinetools-linux-${commandLineToolsVersion}_latest.zip`;
  const archivePath = path.join(temporaryRoot, archiveName);
  const extractPath = path.join(temporaryRoot, 'cmdline-tools');
  const url = `https://dl.google.com/android/repository/${archiveName}`;

  console.log(`[android-e2e] Installing Android command-line tools from ${url}`);
  run('curl', ['--fail', '--location', '--output', archivePath, url]);
  fs.mkdirSync(extractPath, { recursive: true });
  run(isWin ? 'tar.exe' : 'tar', ['-xf', archivePath, '-C', extractPath]);

  const source = path.join(extractPath, 'cmdline-tools');
  const targetParent = executable(path.join('cmdline-tools'));
  const target = executable(path.join('cmdline-tools', 'latest'));
  fs.mkdirSync(targetParent, { recursive: true });
  fs.cpSync(source, target, { recursive: true, force: true });
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function adb(args, options = {}) {
  return run(executable(path.join('platform-tools', isWin ? 'adb.exe' : 'adb')), args, options);
}

function waitForEmulator() {
  const adbDeadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < adbDeadline) {
    if (emulatorProcess.exitCode !== null) {
      throw new Error(`Android emulator exited with code ${emulatorProcess.exitCode}`);
    }
    const devices = adb(['devices'], { capture: true });
    if (devices.split(/\r?\n/).some((line) => line.startsWith(`${serial}\tdevice`))) {
      break;
    }
    sleep(5000);
  }

  const bootDeadline = Date.now() + 10 * 60 * 1000;
  while (Date.now() < bootDeadline) {
    if (emulatorProcess.exitCode !== null) {
      throw new Error(`Android emulator exited with code ${emulatorProcess.exitCode}`);
    }
    try {
      if (adb(['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], { capture: true }) === '1') {
        return;
      }
    } catch {}
    sleep(5000);
  }
  throw new Error('Android emulator did not finish booting within 10 minutes');
}

async function main() {
  javaHome = findJavaHome();
  if (!javaHome) {
    throw new Error('Java 21 is required to install and run Android command-line tools');
  }
  installCommandLineTools();

  const sdkmanager = findCommandLineTool('sdkmanager');
  const avdmanager = findCommandLineTool('avdmanager');
  const emulator = executable(path.join('emulator', isWin ? 'emulator.exe' : 'emulator'));
  if (!sdkmanager || !avdmanager || !fs.existsSync(emulator)) {
    throw new Error(`Android SDK is incomplete at ${sdkRoot}`);
  }

  fs.mkdirSync(avdHome, { recursive: true });
  runShellBatch(sdkmanager, ['--install', 'platform-tools', 'emulator', systemImage], {
    input: `${'y\n'.repeat(20)}`,
  });
  runShellBatch(
    avdmanager,
    [
      'create',
      'avd',
      '--force',
      '--name',
      avdName,
      '--device',
      'pixel_6',
      '--package',
      systemImage,
      '--abi',
      abi,
      '--path',
      path.join(avdHome, avdName),
    ],
    { input: 'no\n' },
  );

  const log = fs.openSync(emulatorLogPath, 'w');
  emulatorProcess = spawn(
    emulator,
    [
      '-avd',
      avdName,
      '-port',
      String(emulatorPort),
      '-no-window',
      '-no-audio',
      '-no-boot-anim',
      '-gpu',
      'swiftshader_indirect',
      '-accel',
      'auto',
      '-no-snapshot',
      '-no-snapshot-save',
    ],
    {
      cwd: workspace,
      env: {
        ...process.env,
        ANDROID_AVD_HOME: avdHome,
        ANDROID_HOME: sdkRoot,
        ANDROID_SDK_ROOT: sdkRoot,
      },
      stdio: ['ignore', log, log],
    },
  );
  fs.closeSync(log);

  waitForEmulator();
  adb(['-s', serial, 'shell', 'input', 'keyevent', '82']);
  adb(['-s', serial, 'shell', 'settings', 'put', 'global', 'window_animation_scale', '0']);
  adb(['-s', serial, 'shell', 'settings', 'put', 'global', 'transition_animation_scale', '0']);
  adb(['-s', serial, 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0']);

  runShellBatch(isWin ? 'npm.cmd' : 'npm', ['run', 'test:android:e2e'], {
    env: {
      ANDROID_SERIAL: serial,
    },
  });
}

main()
  .catch((error) => {
    console.error(error.message || error);
    if (fs.existsSync(emulatorLogPath)) {
      console.error('\n[android-e2e] emulator log:\n', fs.readFileSync(emulatorLogPath, 'utf8'));
    }
    process.exitCode = 1;
  })
  .finally(() => {
    if (emulatorProcess && emulatorProcess.exitCode === null) {
      try {
        adb(['-s', serial, 'emu', 'kill'], { capture: true });
      } catch {}
      emulatorProcess.kill();
    }
    const shutdownDeadline = Date.now() + 30_000;
    while (emulatorProcess?.exitCode === null && Date.now() < shutdownDeadline) {
      sleep(500);
    }
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        fs.rmSync(temporaryRoot, { recursive: true, force: true });
        break;
      } catch (error) {
        if (attempt === 9) {
          console.warn(`[android-e2e] Could not remove temporary directory: ${error.message}`);
          break;
        }
        sleep(500);
      }
    }
  });
