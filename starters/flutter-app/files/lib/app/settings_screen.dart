import 'package:flutter/material.dart';

import '../config.dart';

/// Placeholder settings screen showing build-time configuration.
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key, this.apiBase});

  /// Overrides the configured API base (tests); defaults to `apiBaseUrl()`.
  final Uri? apiBase;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final base = apiBase ?? apiBaseUrl();

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
                  child: Text('About', style: theme.textTheme.titleSmall),
                ),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      const ListTile(
                        leading: Icon(Icons.apps_outlined),
                        title: Text('App'),
                        subtitle: Text('{{app.name}}'),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.cloud_outlined),
                        title: const Text('API base'),
                        subtitle: Text(base?.toString() ?? 'not set'),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 12, 4, 0),
                  child: Text(
                    'Set the API base with --dart-define={{profile.flutter.apiBaseDefine}}=<url>.',
                    style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
