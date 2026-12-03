// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned: replace it with
// your app's HTTP client once you have one. It is never upgraded.
import 'dart:convert';
import 'dart:io';

import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_transport.dart';

/// Calls the auth API over dart:io (iOS, Android, desktop). JSON in and out;
/// sends `Authorization: Bearer` only when the repository passes a token.
class HttpAuthTransport implements AuthTransport {
  HttpAuthTransport(this.baseUrl, {HttpClient? client, this.timeout = const Duration(seconds: 15)})
      : _client = client ?? HttpClient();

  final Uri baseUrl;
  final Duration timeout;
  final HttpClient _client;

  @override
  Future<Object?> send(String method, String path, {Object? body, String? bearerToken}) async {
    final uri = baseUrl.replace(path: '${baseUrl.path}$path');
    final request = await _client.openUrl(method, uri).timeout(timeout);
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    if (bearerToken != null) request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $bearerToken');
    if (body != null) {
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode(body));
    }
    final response = await request.close().timeout(timeout);
    final text = await response.transform(utf8.decoder).join();
    final decoded = _decode(text);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw AuthApiException.fromBody(response.statusCode, decoded);
    }
    return decoded;
  }

  static Object? _decode(String text) {
    if (text.isEmpty) return null;
    try {
      return jsonDecode(text);
    } on FormatException {
      return text;
    }
  }

  void close() => _client.close();
}
