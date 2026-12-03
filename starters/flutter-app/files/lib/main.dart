import 'package:flutter/material.dart';

import 'app/app_shell.dart';
import 'app/theme.dart';

void main() {
  runApp(const App());
}

/// Unbranded on purpose: replace `app/theme.dart` and the screens with your own design system.
class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '{{app.name}}',
      debugShowCheckedModeBanner: false,
      theme: lightTheme(),
      darkTheme: darkTheme(),
      themeMode: ThemeMode.system,
      home: const AppShell(),
    );
  }
}
