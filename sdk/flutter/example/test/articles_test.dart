import 'dart:convert';

import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:cloudbase_example/app_state.dart';
import 'package:cloudbase_example/screens/articles_screen.dart';
import 'package:cloudbase_example/widgets/common.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// A tiny in-memory Cloudbase: Storage files + the "articles" collection.
class FakeCloudbase {
  final files = <Map<String, dynamic>>[];
  final docs = <Map<String, dynamic>>[];
  final calls = <String>[];

  /// Simulates security rules refusing the document.
  bool refuseDocuments = false;

  http.Client get client => MockClient((request) async {
        final path = request.url.path;
        calls.add('${request.method} $path');
        http.Response json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

        if (request.method == 'POST' && path == '/api/v1/files') {
          final file = {'id': files.length + 7, 'url': 'http://127.0.0.1:8000/storage/cover.png', 'original_name': 'cover.png', 'size': 1234, 'mime_type': 'image/png'};
          files.add(file);
          return json({'data': file}, 201);
        }
        if (request.method == 'GET' && path == '/api/v1/files') return json({'data': files});
        if (request.method == 'DELETE' && path.startsWith('/api/v1/files/')) {
          files.removeWhere((f) => '${f['id']}' == path.split('/').last);
          return http.Response('', 204);
        }
        if (request.method == 'POST' && path == '/api/v1/db/articles/documents' && refuseDocuments) {
          return json({'message': 'Refusé par les règles de sécurité du projet.', 'code': 'rules_denied'}, 403);
        }
        if (request.method == 'POST' && path == '/api/v1/db/articles/documents') {
          final doc = {'id': 'doc-${docs.length + 1}', 'owner': 'u-1', 'data': (jsonDecode(request.body) as Map)['data']};
          docs.add(doc);
          return json({'data': doc}, 201);
        }
        if (request.method == 'GET' && path == '/api/v1/db/articles/documents') return json({'data': docs.reversed.toList()});
        if (request.method == 'DELETE' && path.startsWith('/api/v1/db/articles/documents/')) {
          docs.removeWhere((d) => d['id'] == path.split('/').last);
          return http.Response('', 204);
        }
        return json({'message': 'not found'}, 404);
      });
}

void main() {
  testWidgets('an article links a Database document to its Storage cover', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final fake = FakeCloudbase();
    final state = AppState();
    await state.load();
    state.client = CloudbaseClient(baseUrl: 'http://127.0.0.1:8000', projectKey: 'pk_live_test', httpClient: fake.client);
    state.setSession(CloudbaseSession(accessToken: 't', user: const {'uuid': 'u-1', 'roles': ['editor']}));

    await tester.pumpWidget(AppScope(state: state, child: const MaterialApp(home: ArticlesScreen())));
    await tester.pumpAndSettle();
    expect(find.textContaining('Aucun article'), findsOneWidget);

    // Write an article with a generated cover, then publish.
    await tester.tap(find.text('Nouvel article'));
    await tester.pumpAndSettle();
    await tester.runAsync(() async {
      await tester.tap(find.text('Générer'));
      await Future<void>.delayed(const Duration(milliseconds: 300));
    });
    await tester.pump();
    await tester.scrollUntilVisible(find.widgetWithText(TextField, 'Titre'), 200, scrollable: find.byType(Scrollable).first);
    await tester.enterText(find.widgetWithText(TextField, 'Titre'), 'Mon premier article');
    await tester.scrollUntilVisible(find.widgetWithText(TextField, 'Contenu'), 200, scrollable: find.byType(Scrollable).first);
    await tester.enterText(find.widgetWithText(TextField, 'Contenu'), 'Bonjour Cloudbase');
    await tester.scrollUntilVisible(find.text('Publier'), 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Publier'));
    await tester.pumpAndSettle();

    // Storage first, then the document holding the file's reference.
    expect(fake.calls.where((c) => c.startsWith('POST')), ['POST /api/v1/files', 'POST /api/v1/db/articles/documents']);
    final cover = (fake.docs.single['data'] as Map)['cover'] as Map;
    expect(cover['file_id'], fake.files.single['id']);
    expect(cover['url'], fake.files.single['url']);

    // The list shows the article and its link; the detail checks it in Storage.
    expect(find.text('Mon premier article'), findsOneWidget);
    expect(find.text('fichier #7'), findsOneWidget);
    await tester.ensureVisible(find.text('Mon premier article'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Mon premier article'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.textContaining('le lien est valide'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Lien Database ↔ Storage'), findsOneWidget);
    expect(find.text('cover.file_id = id du fichier'), findsOneWidget);

    // Deleting removes both the document and the file.
    await tester.tap(find.byTooltip('Supprimer'), warnIfMissed: true);
    await tester.pumpAndSettle();
    expect(fake.docs, isEmpty);
    expect(fake.files, isEmpty);
    expect(find.textContaining('Aucun article'), findsOneWidget);
  });

  testWidgets('a failed document leaves no orphan file in Storage', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final fake = FakeCloudbase()..refuseDocuments = true;
    final state = AppState();
    await state.load();
    state.client = CloudbaseClient(baseUrl: 'http://127.0.0.1:8000', projectKey: 'pk_live_test', httpClient: fake.client);
    state.setSession(CloudbaseSession(accessToken: 't', user: const {'uuid': 'u-1'}));

    await tester.pumpWidget(AppScope(state: state, child: const MaterialApp(home: ArticleEditorScreen())));
    await tester.runAsync(() async {
      await tester.tap(find.text('Générer'));
      await Future<void>.delayed(const Duration(milliseconds: 300));
    });
    await tester.pump();
    await tester.scrollUntilVisible(find.widgetWithText(TextField, 'Titre'), 200, scrollable: find.byType(Scrollable).first);
    await tester.enterText(find.widgetWithText(TextField, 'Titre'), 'Refusé');
    await tester.scrollUntilVisible(find.text('Publier'), 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Publier'));
    await tester.pumpAndSettle();

    expect(find.textContaining('rules_denied'), findsOneWidget);
    expect(fake.calls, contains('DELETE /api/v1/files/7'));
    expect(fake.files, isEmpty);
  });

  testWidgets('without the editor role, articles are read-only', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final fake = FakeCloudbase();
    final state = AppState();
    await state.load();
    state.client = CloudbaseClient(baseUrl: 'http://127.0.0.1:8000', projectKey: 'pk_live_test', httpClient: fake.client);
    state.setSession(CloudbaseSession(accessToken: 't', user: const {'uuid': 'u-2', 'roles': []}));

    await tester.pumpWidget(AppScope(state: state, child: const MaterialApp(home: ArticlesScreen())));
    await tester.pumpAndSettle();

    expect(find.text('Nouvel article'), findsNothing);
    expect(find.textContaining('Lecture seule'), findsOneWidget);
  });
}
