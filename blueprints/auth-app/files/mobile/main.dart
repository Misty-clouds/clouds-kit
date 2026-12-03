// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned: it replaces the
// starter's lib/main.dart to put the app behind sign-in. It is never upgraded.
//
// Run it against the API (Android emulator: use http://10.0.2.2:3000):
//   flutter run --dart-define={{profile.flutter.apiBaseDefine}}=http://localhost:3000
import 'package:flutter/material.dart';
import 'package:{{profile.flutter.package}}/app/app_shell.dart';
import 'package:{{profile.flutter.package}}/app/home_screen.dart';
import 'package:{{profile.flutter.package}}/app/theme.dart';
import 'package:{{profile.flutter.package}}/auth/account_screen.dart';
import 'package:{{profile.flutter.package}}/auth/http_auth_transport.dart';
import 'package:{{profile.flutter.package}}/auth/sign_in_screen.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_controller.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_repository.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/token_store.dart';
import 'package:{{profile.flutter.package}}/config.dart';

void main() {
  Uri? base;
  String? configError;
  try {
    base = apiBaseUrl();
  } on FormatException catch (error) {
    configError = error.message;
  }

  if (base == null) {
    runApp(App(home: MissingApiBaseScreen(error: configError)));
    return;
  }

  // MemoryTokenStore signs the user out on every launch. Before shipping, back
  // TokenStore with secure storage (e.g. flutter_secure_storage).
  final auth = AuthController(AuthRepository(HttpAuthTransport(base)), MemoryTokenStore());
  auth.restore();
  runApp(App(home: AuthGate(controller: auth)));
}

/// Unbranded on purpose: replace `app/theme.dart` with your design system.
class App extends StatelessWidget {
  const App({super.key, required this.home});

  final Widget home;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '{{app.name}}',
      debugShowCheckedModeBanner: false,
      theme: lightTheme(),
      darkTheme: darkTheme(),
      themeMode: ThemeMode.system,
      home: home,
    );
  }
}

/// Shows sign-in or the app, following [AuthController.status].
class AuthGate extends StatelessWidget {
  const AuthGate({super.key, required this.controller});

  final AuthController controller;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) => switch (controller.status) {
        AuthStatus.unknown => const Scaffold(body: Center(child: CircularProgressIndicator())),
        AuthStatus.signedOut => SignInScreen(controller: controller),
        AuthStatus.signedIn => AppShell(
            destinations: [
              ShellDestination(
                label: 'Home',
                icon: Icons.home_outlined,
                selectedIcon: Icons.home,
                builder: (_) => const HomeScreen(),
              ),
              ShellDestination(
                label: 'Account',
                icon: Icons.person_outline,
                selectedIcon: Icons.person,
                builder: (_) => AccountScreen(controller: controller),
              ),
            ],
          ),
      },
    );
  }
}

/// Shown when the app was started without an API base URL.
class MissingApiBaseScreen extends StatelessWidget {
  const MissingApiBaseScreen({super.key, this.error});

  /// Why the configured value was rejected, when one was given.
  final String? error;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    const command = 'flutter run --dart-define={{profile.flutter.apiBaseDefine}}=http://localhost:3000';

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.cloud_off_outlined, size: 32, color: scheme.primary),
                      const SizedBox(height: 16),
                      Text('Connect {{app.name}} to its API', style: theme.textTheme.titleLarge),
                      const SizedBox(height: 8),
                      Text(
                        error ?? 'No API base URL was given at build time. Start the app with:',
                        style: theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                      ),
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.surfaceContainerHighest,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: SelectableText(
                          command,
                          style: theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace'),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        'On an Android emulator the host machine is http://10.0.2.2:3000, not localhost.',
                        style: theme.textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
