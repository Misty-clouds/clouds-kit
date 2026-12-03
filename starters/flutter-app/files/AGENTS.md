# AGENTS.md — {{app.name}}

Created from the Clouds Kit `{{starter.id}}` starter {{starter.version}}. This file is yours: extend it with
this application's own rules.

1. **Read `.cloudstech/profile.json` first.** `flutter.package` and `flutter.stateManagement` decide
   how toolkit modules are generated.
2. **Toolkit-generated files are recorded in `.cloudstech/kit.lock.json`.** Files marked `generated`
   are replaced by upgrades — customize the `scaffold` files next to them instead.
3. **Configuration comes from `--dart-define`** and is read in `lib/config.dart`. Never put a secret
   in a define: it ships inside the app.
4. **No design system is included.** Replace `lib/app/theme.dart` and the screens with your own; toolkit modules
   are headless.
5. **Definition of done:** `clouds-kit doctor --verify` passes (`flutter analyze`, `flutter test`).
