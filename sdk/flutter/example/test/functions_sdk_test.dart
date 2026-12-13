import 'dart:convert';

import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('functions.invoke sends the session and decodes the answer', () async {
    late http.Request sent;
    final client = CloudbaseClient(
      baseUrl: 'http://127.0.0.1:8000',
      projectKey: 'pk_live_test',
      httpClient: MockClient((request) async {
        sent = request;
        if (request.url.path.endsWith('/boum')) {
          return http.Response(jsonEncode({'message': 'Error: Paiement refusé', 'code': 'function_error'}), 500, headers: {'content-type': 'application/json'});
        }
        return http.Response(jsonEncode({'ok': true, 'echo': jsonDecode(request.body)}), 200, headers: {'content-type': 'application/json'});
      }),
    )..currentSession = const CloudbaseSession(accessToken: 'tok', user: {'uuid': 'u-1'});

    final result = await client.functions.invoke('paiement', body: {'plan': 'pro'}, path: 'checkout', query: {'mode': 'test'});

    expect(result, {'ok': true, 'echo': {'plan': 'pro'}});
    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://127.0.0.1:8000/api/v1/functions/paiement/checkout?mode=test');
    expect(sent.headers['X-Project-Key'], 'pk_live_test');
    expect(sent.headers['Authorization'], 'Bearer tok');

    await expectLater(
      client.functions.invoke('boum'),
      throwsA(isA<CloudbaseException>().having((e) => e.code, 'code', 'function_error').having((e) => e.statusCode, 'status', 500)),
    );
  });
}
