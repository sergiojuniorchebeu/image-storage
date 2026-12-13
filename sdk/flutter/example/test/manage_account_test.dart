import 'dart:convert';

import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:cloudbase_example/app_state.dart';
import 'package:cloudbase_example/screens/manage_account_screen.dart';
import 'package:cloudbase_example/widgets/common.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('rename, then delete the account with its password', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final requests = <String>[];
    var user = <String, dynamic>{'uuid': 'u-1', 'email': 'ada@example.com', 'name': 'Ada', 'has_password': true};

    final state = AppState();
    await state.load();
    state.client = CloudbaseClient(
      baseUrl: 'http://127.0.0.1:8000',
      projectKey: 'pk_live_test',
      httpClient: MockClient((request) async {
        requests.add('${request.method} ${request.url.path} ${request.body}');
        if (request.method == 'PATCH') {
          user = {...user, 'name': (jsonDecode(request.body) as Map)['name']};
          return http.Response(jsonEncode({'data': {'user': user}}), 200);
        }
        if (request.method == 'DELETE') {
          return http.Response(jsonEncode({'data': {'deleted': {'files': 2, 'documents': 5}}}), 200);
        }
        return http.Response('{}', 404);
      }),
    );
    state.setSession(CloudbaseSession(accessToken: 't', user: user));

    await tester.pumpWidget(AppScope(state: state, child: MaterialApp(home: ManageAccountScreen(user: user))));
    await tester.enterText(find.widgetWithText(TextField, 'Nom affiché'), 'Ada Lovelace');
    await tester.tap(find.text('Enregistrer').first);
    await tester.pumpAndSettle();

    expect(requests.first, startsWith('PATCH /api/v1/auth/me'));
    expect(state.session!.user['name'], 'Ada Lovelace');

    await tester.dragUntilVisible(find.text('Supprimer mon compte'), find.byType(ListView), const Offset(0, -200));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Supprimer mon compte'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Mot de passe'), 'secret-pass');
    await tester.tap(find.widgetWithText(FilledButton, 'Supprimer'));
    await tester.pumpAndSettle();

    expect(requests.last, 'DELETE /api/v1/auth/me {"password":"secret-pass"}');
    expect(state.session, isNull);
    expect(state.client.currentSession, isNull);
  });
}
