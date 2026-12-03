// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned and unbranded:
// restyle it with your design system or replace it. It is never upgraded.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_controller.dart';

/// The signed-in user's profile and a sign-out button.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, required this.controller});

  final AuthController controller;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  bool _signingOut = false;

  Future<void> _signOut() async {
    setState(() => _signingOut = true);
    await widget.controller.signOut();
    if (mounted) setState(() => _signingOut = false);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final user = widget.controller.user;
    final name = user?.name.trim() ?? '';
    final initial = name.isEmpty ? '?' : name.characters.first.toUpperCase();
    final localizations = MaterialLocalizations.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      children: [
                        CircleAvatar(
                          radius: 36,
                          backgroundColor: scheme.primaryContainer,
                          foregroundColor: scheme.onPrimaryContainer,
                          child: Text(initial, style: theme.textTheme.headlineMedium?.copyWith(color: scheme.onPrimaryContainer)),
                        ),
                        const SizedBox(height: 16),
                        Text(name.isEmpty ? 'Signed in' : name, style: theme.textTheme.titleLarge, textAlign: TextAlign.center),
                        if (user != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            user.email,
                            style: theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                            textAlign: TextAlign.center,
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                if (user != null) ...[
                  const SizedBox(height: 16),
                  Card(
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: [
                        ListTile(
                          leading: const Icon(Icons.mail_outline),
                          title: const Text('Email'),
                          subtitle: Text(user.email),
                          trailing: IconButton(
                            tooltip: 'Copy email',
                            icon: const Icon(Icons.copy_outlined),
                            onPressed: () => Clipboard.setData(ClipboardData(text: user.email)),
                          ),
                        ),
                        const Divider(height: 1),
                        ListTile(
                          leading: const Icon(Icons.calendar_today_outlined),
                          title: const Text('Member since'),
                          subtitle: Text(localizations.formatMediumDate(user.createdAt.toLocal())),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 24),
                OutlinedButton.icon(
                  onPressed: _signingOut ? null : _signOut,
                  icon: const Icon(Icons.logout),
                  label: Text(_signingOut ? 'Signing out…' : 'Sign out'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
