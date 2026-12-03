import 'package:flutter/material.dart';

import 'home_screen.dart';
import 'settings_screen.dart';

/// One top-level destination of [AppShell].
class ShellDestination {
  const ShellDestination({
    required this.label,
    required this.icon,
    required this.selectedIcon,
    required this.builder,
  });

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final WidgetBuilder builder;
}

/// The default destinations: Home and Settings.
const List<ShellDestination> defaultDestinations = [
  ShellDestination(
    label: 'Home',
    icon: Icons.home_outlined,
    selectedIcon: Icons.home,
    builder: _home,
  ),
  ShellDestination(
    label: 'Settings',
    icon: Icons.settings_outlined,
    selectedIcon: Icons.settings,
    builder: _settings,
  ),
];

Widget _home(BuildContext context) => const HomeScreen();
Widget _settings(BuildContext context) => const SettingsScreen();

/// Top-level navigation: a [NavigationBar] on phones, a [NavigationRail] from
/// [railBreakpoint] up. Each destination keeps its state when you switch tabs.
class AppShell extends StatefulWidget {
  const AppShell({super.key, List<ShellDestination>? destinations})
      : destinations = destinations ?? defaultDestinations;

  /// Logical width at which navigation moves into a side rail.
  static const double railBreakpoint = 840;

  final List<ShellDestination> destinations;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  int _index = 0;

  void _select(int index) {
    if (index != _index) setState(() => _index = index);
  }

  @override
  Widget build(BuildContext context) {
    final destinations = widget.destinations;
    final index = _index.clamp(0, destinations.length - 1);
    final pages = IndexedStack(
      index: index,
      children: [for (final destination in destinations) Builder(builder: destination.builder)],
    );

    if (destinations.length < 2) return pages;

    final wide = MediaQuery.sizeOf(context).width >= AppShell.railBreakpoint;
    if (wide) {
      return Scaffold(
        body: Row(
          children: [
            SafeArea(
              child: NavigationRail(
                selectedIndex: index,
                onDestinationSelected: _select,
                labelType: NavigationRailLabelType.all,
                destinations: [
                  for (final destination in destinations)
                    NavigationRailDestination(
                      icon: Icon(destination.icon),
                      selectedIcon: Icon(destination.selectedIcon),
                      label: Text(destination.label),
                    ),
                ],
              ),
            ),
            const VerticalDivider(width: 1, thickness: 1),
            Expanded(child: pages),
          ],
        ),
      );
    }

    return Scaffold(
      body: pages,
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: _select,
        destinations: [
          for (final destination in destinations)
            NavigationDestination(
              icon: Icon(destination.icon),
              selectedIcon: Icon(destination.selectedIcon),
              label: destination.label,
            ),
        ],
      ),
    );
  }
}
