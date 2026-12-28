const fs = require('fs');
const path = require('path');

const buildFile = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
const oldMarker = '// AIRPLAIN_ANDROID_INSTRUMENTATION_CONFIG';
const marker = '// AIRPLAIN_ANDROID_TEST_CONFIG';

if (!fs.existsSync(buildFile)) {
  throw new Error(`Android app build file does not exist: ${buildFile}`);
}

let content = fs.readFileSync(buildFile, 'utf8');
if (content.includes(marker)) {
  process.exit(0);
}

const oldMarkerIndex = content.indexOf(oldMarker);
if (oldMarkerIndex >= 0) {
  content = content.slice(0, oldMarkerIndex).trimEnd();
}

content += `

${marker}
android {
    testBuildType project.hasProperty("AIRPLAIN_E2E") ? "e2e" : "debug"

    defaultConfig {
        testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        e2e {
            initWith release
            minifyEnabled false
            shrinkResources false
            signingConfig signingConfigs.debug
            matchingFallbacks = ['release']
        }
    }
}

if (project.hasProperty("AIRPLAIN_E2E")) {
    gradle.taskGraph.whenReady { graph ->
        graph.allTasks.each { task ->
            if (task.name.startsWith("lintVital")) {
                task.enabled = false
            }
        }
    }
}

dependencies {
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.uiautomator:uiautomator:2.3.0")
}
`;

fs.writeFileSync(buildFile, content);
