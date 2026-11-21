/// Build-time configuration passed with `--dart-define`.
///
/// `flutter run --dart-define={{profile.flutter.apiBaseDefine}}=https://api.example.com`
/// An Android emulator reaches the host machine at http://10.0.2.2, not localhost.
const String _apiBase = String.fromEnvironment('{{profile.flutter.apiBaseDefine}}');

/// The API base URL without a trailing slash, or null when none was given.
Uri? apiBaseUrl([String value = _apiBase]) {
  final trimmed = value.trim();
  if (trimmed.isEmpty) return null;
  final uri = Uri.tryParse(trimmed);
  if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
    throw FormatException('{{profile.flutter.apiBaseDefine}} must be an absolute URL', trimmed);
  }
  final path = uri.path.replaceAll(RegExp(r'/+$'), '');
  return uri.replace(path: path);
}
