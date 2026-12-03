// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:{{profile.flutter.package}}/auth/sign_in_screen.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_controller.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_repository.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/auth_transport.dart';
import 'package:{{profile.flutter.package}}/cloudstech/auth/token_store.dart';

/// Accepts one password; everything else is the API's 401.
class _FakeAuthApi implements AuthTransport {
  @override
  Future<Object?> send(String method, String path, {Object? body, String? bearerToken}) async {
    final input = body is Map ? body : const <String, Object?>{};
    if (path.endsWith('/login') && input['password'] == 'correct horse battery') {
      return <String, Object?>{
        'user': <String, Object?>{
          'id': '0194f0b2-9d2f-7e4b-8b62-3a7d4f2c8b21',
          'email': 'ada@example.com',
          'name': 'Ada Lovelace',
          'createdAt': '2026-12-03T10:00:00.000Z',
        },
        'token': 'header.payload.signature',
        'expiresAt': '2026-12-10T10:00:00.000Z',
      };
    }
    throw const AuthApiException(401, 'Wrong email or password');
  }
}

Future<AuthController> _pump(WidgetTester tester) async {
  final controller = AuthController(AuthRepository(_FakeAuthApi()), MemoryTokenStore());
  await controller.restore();
  await tester.pumpWidget(MaterialApp(home: SignInScreen(controller: controller)));
  return controller;
}

Future<void> _signIn(WidgetTester tester, String password) async {
  await tester.enterText(find.byKey(const ValueKey('auth-email')), 'ada@example.com');
  await tester.enterText(find.byKey(const ValueKey('auth-password')), password);
  await tester.tap(find.byKey(const ValueKey('auth-submit')));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('signing in moves the controller to signedIn', (tester) async {
    final controller = await _pump(tester);
    expect(controller.status, AuthStatus.signedOut);

    await _signIn(tester, 'correct horse battery');

    expect(controller.status, AuthStatus.signedIn);
    expect(controller.user?.email, 'ada@example.com');
  });

  testWidgets('a 401 shows the error message', (tester) async {
    final controller = await _pump(tester);

    await _signIn(tester, 'wrong password');

    expect(controller.status, AuthStatus.signedOut);
    expect(find.text('Wrong email or password'), findsOneWidget);
  });

  testWidgets('empty fields are validated before calling the API', (tester) async {
    await _pump(tester);

    await tester.tap(find.byKey(const ValueKey('auth-submit')));
    await tester.pump();

    expect(find.text('Enter your email address'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
  });
}
