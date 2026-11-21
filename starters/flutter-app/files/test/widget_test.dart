import 'package:flutter_test/flutter_test.dart';
import 'package:{{app.dartName}}/main.dart';

void main() {
  testWidgets('home screen renders', (tester) async {
    await tester.pumpWidget(const App());
    expect(find.text('Created with Clouds Kit.'), findsOneWidget);
  });
}
