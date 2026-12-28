import { render } from '@testing-library/react-native';

import DatetimeInput from '@/components/DatetimeInput';

jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: {
    open: jest.fn(),
  },
}));
jest.mock('@/components/Button', () => {
  const { Pressable, Text } = require('react-native');
  return ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  );
});
jest.mock('@/helpers/localization', () => ({
  useLocale: () => 'en-US',
}));

describe('DatetimeInput', () => {
  it('reflects a cleared controlled value', () => {
    const screen = render(
      <DatetimeInput mode="date" timezone="UTC" value="2026-06-01 12:00:00+00:00" onChange={jest.fn()} />,
    );

    expect(screen.getByText('June 1, 2026')).toBeTruthy();

    screen.rerender(<DatetimeInput mode="date" timezone="UTC" value={undefined} onChange={jest.fn()} />);

    expect(screen.getByText('📅')).toBeTruthy();
    expect(screen.queryByText('June 1, 2026')).toBeNull();
  });
});
