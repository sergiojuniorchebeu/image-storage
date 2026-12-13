import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:cloudbase_example/app_state.dart';
import 'package:cloudbase_example/main.dart';
import 'package:cloudbase_example/widgets/common.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('without .env, the welcome screen asks for configuration, then opens sign-up', (tester) async {
    SharedPreferences.setMockInitialValues({});
    AppState.readBundledEnv = false;
    addTearDown(() => AppState.readBundledEnv = true);
    final state = AppState();
    await state.load();

    await tester.pumpWidget(AppScope(state: state, child: const CloudbaseExampleApp()));
    expect(find.text('Configuration requise'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Créer un compte')).onPressed, isNull);

    await state.saveSettings(baseUrl: 'http://localhost:8000/', projectKey: 'pk_live_test');
    await tester.pumpAndSettle();
    expect(state.baseUrl, 'http://localhost:8000');
    expect(find.text('Configuration requise'), findsNothing);

    await tester.tap(find.widgetWithText(FilledButton, 'Créer un compte'));
    await tester.pumpAndSettle();
    expect(find.text('Créer mon compte'), findsOneWidget);
    expect(find.text('S’inscrire avec une passkey'), findsOneWidget);
  });

  testWidgets('an open session shows the account screen', (tester) async {
    SharedPreferences.setMockInitialValues({'cloudbase.baseUrl': 'http://localhost:8000', 'cloudbase.projectKey': 'pk_live_test'});
    final state = AppState();
    await state.load();
    state.setSession(CloudbaseSession(accessToken: 't', user: const {'email': 'ada@example.com', 'uuid': 'u-1', 'name': 'Ada'}, expiresAt: DateTime(2030)));

    await tester.pumpWidget(AppScope(state: state, child: const CloudbaseExampleApp()));
    await tester.pump();

    expect(find.text('Mon compte'), findsOneWidget);
    expect(find.text('Ada'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Se déconnecter'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Se déconnecter'), findsOneWidget);
  });
}
