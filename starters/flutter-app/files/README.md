# {{app.name}}

Flutter app created from the Clouds Kit `{{starter.id}}` starter ({{starter.version}}).

```bash
flutter create --platforms=ios,android .     # add platform runners (existing files are kept)
flutter run --dart-define={{profile.flutter.apiBaseDefine}}=http://localhost:3000
flutter analyze && flutter test
```

Unbranded on purpose: `lib/app/` holds a neutral Material 3 theme and an adaptive shell
(`AppShell`); bring your own design system. Add capabilities with Clouds Kit
(`clouds-kit kit list`). See `AGENTS.md`.
