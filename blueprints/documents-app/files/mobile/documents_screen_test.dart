// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_models.dart';
import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_repository.dart';
import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_transport.dart';
import 'package:{{profile.flutter.package}}/documents/documents_screen.dart';

class _OneDocument implements DocumentsTransport {
  @override
  Future<Object?> send(String method, String path, {Map<String, String>? query, Object? body}) async => <String, Object?>{
        'items': <Object?>[
          <String, Object?>{
            'id': '0193a5f0-0000-7000-8000-000000000001',
            'name': 'contract.pdf',
            'mimeType': 'application/pdf',
            'kind': 'pdf',
            'sizeBytes': 2048,
            'subjectType': null,
            'subjectId': null,
            'version': 1,
            'createdAt': '2026-11-20T10:00:00.000Z',
            'uploadedAt': '2026-11-20T10:00:01.000Z',
          },
        ],
        'total': 1,
        'page': 1,
        'pages': 1,
      };

  @override
  Future<void> putObject(UploadTicket ticket, Uint8List bytes) async {}
}

void main() {
  testWidgets('lists documents from the repository', (tester) async {
    await tester.pumpWidget(MaterialApp(home: DocumentsScreen(repository: DocumentsRepository(_OneDocument()))));
    await tester.pumpAndSettle();
    expect(find.text('contract.pdf'), findsOneWidget);
    expect(find.text('pdf · 2048 bytes'), findsOneWidget);
  });
}
