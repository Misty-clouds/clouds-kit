// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned and unbranded:
// restyle it with your design system or delete it. It is never upgraded.
//
// Show it with:
//   home: DocumentsScreen(repository: DocumentsRepository(HttpDocumentsTransport(apiBaseUrl()!)))
import 'package:flutter/material.dart';
import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_models.dart';
import 'package:{{profile.flutter.package}}/cloudstech/documents/documents_repository.dart';

class DocumentsScreen extends StatefulWidget {
  const DocumentsScreen({super.key, required this.repository});

  final DocumentsRepository repository;

  @override
  State<DocumentsScreen> createState() => _DocumentsScreenState();
}

class _DocumentsScreenState extends State<DocumentsScreen> {
  late Future<DocumentList> _documents = widget.repository.list(const DocumentFilter(limit: 20));

  Future<void> _refresh() async {
    final next = widget.repository.list(const DocumentFilter(limit: 20));
    setState(() {
      _documents = next;
    });
    await next;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Documents')),
      body: FutureBuilder<DocumentList>(
        future: _documents,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Center(child: Text('Could not load documents: ${snapshot.error}'));
          }
          final list = snapshot.data;
          if (list == null) return const Center(child: CircularProgressIndicator());
          if (list.items.isEmpty) return const Center(child: Text('No documents yet.'));
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView.builder(
              itemCount: list.items.length,
              itemBuilder: (context, index) {
                final document = list.items[index];
                return ListTile(
                  title: Text(document.name),
                  subtitle: Text('${document.kind.name} · ${document.sizeBytes} bytes'),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
