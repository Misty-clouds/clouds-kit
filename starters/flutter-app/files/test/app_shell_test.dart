import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:{{app.dartName}}/app/app_shell.dart';
import 'package:{{app.dartName}}/app/theme.dart';

Widget _wrap(Widget child) => MaterialApp(theme: lightTheme(), darkTheme: darkTheme(), home: child);

void main() {
  testWidgets('shows Home first and switches to Settings', (tester) async {
    await tester.pumpWidget(_wrap(const AppShell()));

    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.text('Created with Clouds Kit. This shell is unbranded: bring your own theme and screens.'),
        findsOneWidget);

    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('Settings')));
    await tester.pumpAndSettle();

    expect(find.text('API base'), findsOneWidget);
    expect(find.text('not set'), findsOneWidget);
  });

  testWidgets('keeps tab state when switching back', (tester) async {
    await tester.pumpWidget(_wrap(AppShell(destinations: [
      ShellDestination(
        label: 'Counter',
        icon: Icons.add_circle_outline,
        selectedIcon: Icons.add_circle,
        builder: (_) => const _Counter(),
      ),
      ShellDestination(
        label: 'Other',
        icon: Icons.circle_outlined,
        selectedIcon: Icons.circle,
        builder: (_) => const Center(child: Text('other tab')),
      ),
    ])));

    await tester.tap(find.byType(ElevatedButton));
    await tester.pump();
    expect(find.text('count 1'), findsOneWidget);

    await tester.tap(find.text('Other'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Counter'));
    await tester.pumpAndSettle();
    expect(find.text('count 1'), findsOneWidget);
  });

  testWidgets('uses a navigation rail on wide screens', (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_wrap(const AppShell()));

    expect(find.byType(NavigationRail), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
  });
}

class _Counter extends StatefulWidget {
  const _Counter();

  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  int _count = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: ElevatedButton(onPressed: () => setState(() => _count++), child: Text('count $_count')),
        ),
      );
}
