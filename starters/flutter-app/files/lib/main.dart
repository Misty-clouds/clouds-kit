import 'package:flutter/material.dart';

void main() {
  runApp(const App());
}

/// Unbranded on purpose: replace the theme and home screen with your own design system.
class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '{{app.name}}',
      home: const HomeScreen(),
    );
  }
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('{{app.name}}')),
      body: const Center(child: Text('Created with Clouds Kit.')),
    );
  }
}
