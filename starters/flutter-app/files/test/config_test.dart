import 'package:flutter_test/flutter_test.dart';
import 'package:{{app.dartName}}/config.dart';

void main() {
  test('unset means no API base', () {
    expect(apiBaseUrl(''), isNull);
  });

  test('trailing slashes are dropped', () {
    expect(apiBaseUrl('http://localhost:3000/').toString(), 'http://localhost:3000');
    expect(apiBaseUrl('https://api.example.com/v1//').toString(), 'https://api.example.com/v1');
  });

  test('a relative value fails loudly', () {
    expect(() => apiBaseUrl('/api'), throwsFormatException);
  });
}
