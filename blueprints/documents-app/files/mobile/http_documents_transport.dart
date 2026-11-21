// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned: replace it with
// your app's HTTP client once you have one. It is never upgraded.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_models.dart';
import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_transport.dart';

/// Calls the API with a bearer token over dart:io (iOS and Android).
class HttpDocumentsTransport implements DocumentsTransport {
  HttpDocumentsTransport(this.baseUrl, {this.token, HttpClient? client}) : _client = client ?? HttpClient();

  final Uri baseUrl;
  final String? token;
  final HttpClient _client;

  @override
  Future<Object?> send(String method, String path, {Map<String, String>? query, Object? body}) async {
    final uri = baseUrl.replace(path: '${baseUrl.path}$path', queryParameters: query);
    final request = await _client.openUrl(method, uri);
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final bearer = token;
    if (bearer != null) request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $bearer');
    if (body != null) {
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode(body));
    }
    final response = await request.close();
    final text = await response.transform(utf8.decoder).join();
    final Object? decoded = text.isEmpty ? null : jsonDecode(text);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = decoded is Map<String, Object?> && decoded['message'] is String ? decoded['message']! as String : 'HTTP ${response.statusCode}';
      throw DocumentsApiException(response.statusCode, message);
    }
    return decoded;
  }

  /// Signed storage URL: send exactly the ticket's headers and never the app's credentials.
  @override
  Future<void> putObject(UploadTicket ticket, Uint8List bytes) async {
    final request = await _client.openUrl(ticket.method, ticket.url);
    ticket.headers.forEach((name, value) => request.headers.set(name, value));
    request.add(bytes);
    final response = await request.close();
    await response.drain<void>();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw DocumentsApiException(response.statusCode, 'Upload to storage failed');
    }
  }
}
