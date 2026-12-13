import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

/// Client for a Cloudbase project: the URL and the project key (pk_live_…),
/// which is safe to ship inside a mobile or web app. Use whichever services
/// are switched on in the console; the project's security rules apply.
class CloudbaseClient {
  CloudbaseClient({required this.baseUrl, required this.projectKey, http.Client? httpClient})
      : _http = httpClient ?? http.Client();

  /// Reads CLOUDBASE_URL and CLOUDBASE_PROJECT_KEY, passed at build time:
  /// `flutter run --dart-define-from-file=.env`.
  factory CloudbaseClient.fromEnvironment({http.Client? httpClient}) {
    const url = String.fromEnvironment('CLOUDBASE_URL');
    const key = String.fromEnvironment('CLOUDBASE_PROJECT_KEY');
    if (url.isEmpty || key.isEmpty) {
      throw StateError('CLOUDBASE_URL et CLOUDBASE_PROJECT_KEY manquent : lancez « flutter run --dart-define-from-file=.env ».');
    }
    return CloudbaseClient(baseUrl: url, projectKey: key, httpClient: httpClient);
  }

  final String baseUrl;
  final String projectKey;
  final http.Client _http;

  /// The signed-in user's session, kept by every sign-in method and cleared
  /// by [signOut]. Set it yourself to restore a session saved on the device.
  CloudbaseSession? currentSession;

  CloudbaseSession _keep(CloudbaseSession session) => currentSession = session;

  /// Roles of the signed-in user (set in the console or by a server).
  /// For the interface only: security comes from the project's rules.
  List<String> get roles => currentSession?.roles ?? const [];

  bool hasRole(String role) => roles.contains(role);

  /// The project behind the key, and which services are switched on.
  Future<CloudbaseProject> project() async {
    final data = await _send('GET', '/api/v1/project', session: null, anonymous: true);
    return CloudbaseProject.fromJson(data['data'] as Map<String, dynamic>);
  }

  // --- E-mail + password -------------------------------------------------

  /// Creates an account. When the project requires e-mail verification, no
  /// session is returned yet: call [verifyEmail] with the code received.
  Future<CloudbaseSignUpResult> signUp({required String email, required String password, String? name}) async {
    final data = await _post('/api/v1/auth/signup', {'email': email, 'password': password, if (name != null) 'name': name});
    final payload = data['data'] as Map<String, dynamic>;

    return CloudbaseSignUpResult(
      verificationRequired: payload['verification_required'] == true,
      session: payload['access_token'] != null ? _keep(CloudbaseSession.fromJson(payload)) : null,
      debugCode: data['debug_code'] as String?,
    );
  }

  Future<CloudbaseSession> signIn({required String email, required String password}) async {
    final data = await _post('/api/v1/auth/login', {'email': email, 'password': password});
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  Future<CloudbaseSession> verifyEmail({required String email, required String code}) async {
    final data = await _post('/api/v1/auth/email/verify', {'email': email, 'code': code});
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  /// Returns the code only on a local Cloudbase server (debug), null otherwise.
  Future<String?> resendVerification({required String email}) async =>
      (await _post('/api/v1/auth/email/resend', {'email': email}))['debug_code'] as String?;

  /// Returns the code only on a local Cloudbase server (debug), null otherwise.
  Future<String?> forgotPassword({required String email}) async =>
      (await _post('/api/v1/auth/password/forgot', {'email': email}))['debug_code'] as String?;

  Future<CloudbaseSession> resetPassword({required String email, required String code, required String password}) async {
    final data = await _post('/api/v1/auth/password/reset', {'email': email, 'code': code, 'password': password});
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  // --- E-mail OTP ---------------------------------------------------------

  /// Returns the code only on a local Cloudbase server (debug), null otherwise.
  Future<String?> requestOtp({required String email, String? name}) async =>
      (await _post('/api/v1/auth/otp/request', {'email': email, if (name != null) 'name': name}))['debug_code'] as String?;

  Future<CloudbaseSession> verifyOtp({required String email, required String code}) async {
    final data = await _post('/api/v1/auth/otp/verify', {'email': email, 'code': code});
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  // --- OAuth (Google, GitHub) ------------------------------------------------

  /// URL to open in a browser (e.g. with flutter_web_auth_2). [redirectTo] must
  /// be listed in the project's "URLs de redirection" in the Cloudbase console.
  Uri oauthUrl({required String provider, required String redirectTo, required CloudbasePkce pkce}) {
    return Uri.parse('$baseUrl/api/v1/auth/oauth/$provider/authorize').replace(queryParameters: {
      'project_key': projectKey,
      'redirect_to': redirectTo,
      'code_challenge': pkce.challenge,
      'code_challenge_method': 'S256',
    });
  }

  /// Trades the one-time `code` received on [redirectTo] for a session.
  Future<CloudbaseSession> exchangeOAuthCode({required String code, required CloudbasePkce pkce}) async {
    final data = await _post('/api/v1/auth/oauth/exchange', {'code': code, 'code_verifier': pkce.verifier});
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  // --- Passkeys (WebAuthn) --------------------------------------------------
  //
  // Cloudbase returns standard WebAuthn JSON. Pass `options` to your platform
  // passkeys plugin (Android Credential Manager / iOS AuthenticationServices)
  // and send back the JSON credential it produces.

  /// Options to create a passkey for the signed-in user.
  Future<CloudbasePasskeyChallenge> passkeyRegistrationOptions([CloudbaseSession? session]) async {
    final data = await _send('POST', '/api/v1/auth/passkeys/register/options', session: session);
    return CloudbasePasskeyChallenge.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<Map<String, dynamic>> registerPasskey({
    required String challengeId,
    required Map<String, dynamic> credential,
    String? name,
    CloudbaseSession? session,
  }) async {
    final data = await _send('POST', '/api/v1/auth/passkeys/register',
        session: session, body: {'challenge_id': challengeId, 'credential': credential, if (name != null) 'name': name});
    return data['data'] as Map<String, dynamic>;
  }

  /// Passkey-only sign-up, step 1. When `verificationRequired` is true, a
  /// 6-digit code was e-mailed: ask for it while the user creates the passkey.
  Future<CloudbasePasskeyChallenge> passkeySignUpOptions({required String email, String? name}) async {
    final data = await _send('POST', '/api/v1/auth/passkeys/signup/options', anonymous: true, body: {'email': email, if (name != null) 'name': name});
    return CloudbasePasskeyChallenge.fromJson(data['data'] as Map<String, dynamic>, debugCode: data['debug_code'] as String?);
  }

  /// Step 2: creates the account and its passkey, and opens a session.
  Future<CloudbaseSession> signUpWithPasskey({
    required String challengeId,
    required Map<String, dynamic> credential,
    String? code,
    String? passkeyName,
  }) async {
    final data = await _send('POST', '/api/v1/auth/passkeys/signup', anonymous: true, body: {
      'challenge_id': challengeId,
      'credential': credential,
      if (code != null) 'code': code,
      if (passkeyName != null) 'name': passkeyName,
    });
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  /// Without [email], the device proposes its passkeys for the project's domain.
  Future<CloudbasePasskeyChallenge> passkeyLoginOptions({String? email}) async {
    final data = await _send('POST', '/api/v1/auth/passkeys/login/options', anonymous: true, body: {if (email != null) 'email': email});
    return CloudbasePasskeyChallenge.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<CloudbaseSession> signInWithPasskey({required String challengeId, required Map<String, dynamic> credential}) async {
    final data = await _send('POST', '/api/v1/auth/passkeys/login', anonymous: true, body: {'challenge_id': challengeId, 'credential': credential});
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  Future<List<Map<String, dynamic>>> listPasskeys([CloudbaseSession? session]) async {
    final data = await _send('GET', '/api/v1/auth/passkeys', session: session);
    return (data['data'] as List).cast<Map<String, dynamic>>();
  }

  Future<void> deletePasskey(String passkeyId, {CloudbaseSession? session}) =>
      _send('DELETE', '/api/v1/auth/passkeys/$passkeyId', session: session);

  // --- Session --------------------------------------------------------------

  Future<Map<String, dynamic>> me([CloudbaseSession? session]) async {
    final data = await _send('GET', '/api/v1/auth/me', session: session);
    return (data['data'] as Map<String, dynamic>)['user'] as Map<String, dynamic>;
  }

  /// Exchanges a session close to expiry for a new one (the old token is revoked).
  Future<CloudbaseSession> refreshSession([CloudbaseSession? session]) async {
    final data = await _send('POST', '/api/v1/auth/refresh', session: session);
    return _keep(CloudbaseSession.fromJson(data['data'] as Map<String, dynamic>));
  }

  // --- Account (signed-in user) ---------------------------------------------

  /// Changes the display name; null clears it. Returns the updated user.
  Future<Map<String, dynamic>> updateProfile({String? name}) async {
    final data = await _send('PATCH', '/api/v1/auth/me', body: {'name': name});
    return _keepUser(data);
  }

  /// Users with a password must give [currentPassword]; others (code, Google,
  /// passkey) add one this way. The other sessions are closed.
  Future<Map<String, dynamic>> changePassword({String? currentPassword, required String newPassword}) async {
    final data = await _send('POST', '/api/v1/auth/password/change',
        body: {if (currentPassword != null) 'current_password': currentPassword, 'password': newPassword});
    return _keepUser(data);
  }

  /// Step 1: a code is e-mailed to [email]. Returns it only on a local server.
  Future<String?> requestEmailChange(String email) async =>
      (await _send('POST', '/api/v1/auth/email/change', body: {'email': email}))['debug_code'] as String?;

  /// Step 2: the code received on the new address. Returns the updated user.
  Future<Map<String, dynamic>> confirmEmailChange(String code) async {
    final data = await _send('POST', '/api/v1/auth/email/change/confirm', body: {'code': code});
    return _keepUser(data);
  }

  /// Deletes the account with its files and documents (required by the App
  /// Store for apps with sign-up). [password] is needed if the user has one.
  /// Returns how many files and documents were removed.
  Future<Map<String, dynamic>> deleteAccount({String? password}) async {
    final data = await _send('DELETE', '/api/v1/auth/me', body: {if (password != null) 'password': password});
    currentSession = null;
    return Map<String, dynamic>.from((data['data'] as Map)['deleted'] as Map);
  }

  Map<String, dynamic> _keepUser(Map<String, dynamic> data) {
    final user = Map<String, dynamic>.from((data['data'] as Map)['user'] as Map);
    final session = currentSession;
    if (session != null) currentSession = session.copyWith(user: user);
    return user;
  }

  Future<void> signOut([CloudbaseSession? session]) async {
    try {
      await _send('POST', '/api/v1/auth/logout', session: session);
    } finally {
      if (session == null || identical(session, currentSession)) currentSession = null;
    }
  }

  // --- Storage & Database (Firebase-style) ----------------------------------
  //
  // Calls carry the current session when signed in (visitors otherwise). What
  // each caller may do is set by the project's security rules in the console.

  /// Files: `cloudbase.storage.upload(bytes: …, filename: 'photo.png')`.
  late final CloudbaseStorage storage = CloudbaseStorage._(this);

  /// Server-side code: `cloudbase.functions.invoke('paiement', body: {...})`.
  late final CloudbaseFunctions functions = CloudbaseFunctions._(this);

  /// Documents: `cloudbase.collection('notes').add({'title': 'Idée'})`.
  /// Collections are created on first write.
  CloudbaseCollection collection(String name) => CloudbaseCollection._(this, name);

  // --- Internals ------------------------------------------------------------

  Map<String, String> _headers([CloudbaseSession? session]) => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Project-Key': projectKey,
        if (session != null) 'Authorization': 'Bearer ${session.accessToken}',
      };

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body) async {
    final response = await _http.post(Uri.parse('$baseUrl$path'), headers: _headers(), body: jsonEncode(body));
    return _decode(response);
  }

  /// Uses [session], else the current one; [anonymous] sends none at all.
  Future<Map<String, dynamic>> _send(String method, String path, {CloudbaseSession? session, Map<String, dynamic>? body, bool anonymous = false}) async {
    final request = http.Request(method, Uri.parse('$baseUrl$path'))..headers.addAll(_headers(anonymous ? null : session ?? currentSession));
    if (body != null) request.body = jsonEncode(body);
    return _decode(await http.Response.fromStream(await _http.send(request)));
  }

  Map<String, dynamic> _decode(http.Response response) {
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body) as Map<String, dynamic>;
    }

    throw _error(response);
  }

  CloudbaseException _error(http.Response response) {
    Map<String, dynamic> body;
    try {
      body = jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {
      body = const {};
    }

    return CloudbaseException(
      response.statusCode,
      (body['message'] as String?) ?? 'Erreur Cloudbase (${response.statusCode})',
      code: body['code'] as String?,
    );
  }
}

/// PKCE pair: the challenge goes in the browser URL, the verifier stays in the
/// app and is only sent to Cloudbase when exchanging the code.
class CloudbasePkce {
  const CloudbasePkce._(this.verifier, this.challenge);

  factory CloudbasePkce.generate() {
    final random = Random.secure();
    final verifier = base64UrlEncode(List<int>.generate(48, (_) => random.nextInt(256))).replaceAll('=', '');
    final challenge = base64UrlEncode(sha256.convert(ascii.encode(verifier)).bytes).replaceAll('=', '');
    return CloudbasePkce._(verifier, challenge);
  }

  final String verifier;
  final String challenge;
}

/// A WebAuthn ceremony: `options` is standard WebAuthn JSON for the platform.
class CloudbasePasskeyChallenge {
  const CloudbasePasskeyChallenge({
    required this.challengeId,
    required this.options,
    this.verificationRequired = false,
    this.debugCode,
  });

  factory CloudbasePasskeyChallenge.fromJson(Map<String, dynamic> json, {String? debugCode}) => CloudbasePasskeyChallenge(
        challengeId: json['challenge_id'] as String,
        options: json['options'] as Map<String, dynamic>,
        verificationRequired: json['verification_required'] == true,
        debugCode: debugCode,
      );

  final String challengeId;
  final Map<String, dynamic> options;

  /// Sign-up only: an e-mailed code must be sent with signUpWithPasskey().
  final bool verificationRequired;

  /// The e-mailed code, returned only by a local Cloudbase server (debug).
  final String? debugCode;
}

class CloudbaseStorage {
  CloudbaseStorage._(this._client);

  final CloudbaseClient _client;

  /// Uploads an image (JPEG, PNG, WEBP) or a PDF; returns the file with its public `url`.
  Future<Map<String, dynamic>> upload({required List<int> bytes, required String filename, CloudbaseSession? session}) async {
    final request = http.MultipartRequest('POST', Uri.parse('${_client.baseUrl}/api/v1/files'))
      ..headers.addAll(_client._headers(session ?? _client.currentSession)..remove('Content-Type'))
      ..files.add(http.MultipartFile.fromBytes('file', bytes, filename: filename));
    final response = await http.Response.fromStream(await _client._http.send(request));
    return _client._decode(response)['data'] as Map<String, dynamic>;
  }

  Future<List<Map<String, dynamic>>> list({CloudbaseSession? session}) async {
    final data = await _client._send('GET', '/api/v1/files', session: session);
    return (data['data'] as List).cast<Map<String, dynamic>>();
  }

  Future<void> delete(int fileId, {CloudbaseSession? session}) => _client._send('DELETE', '/api/v1/files/$fileId', session: session);
}

class CloudbaseFunctions {
  CloudbaseFunctions._(this._client);

  final CloudbaseClient _client;

  /// Calls a function with the current session (if signed in). Returns the
  /// decoded JSON, or the text when the function does not answer JSON.
  /// Errors (status >= 400) throw a [CloudbaseException].
  Future<dynamic> invoke(
    String name, {
    Object? body,
    String method = 'POST',
    String path = '',
    Map<String, String>? query,
    Map<String, String>? headers,
    CloudbaseSession? session,
  }) async {
    final suffix = path.isEmpty ? '' : '/${path.replaceFirst(RegExp(r'^/+'), '')}';
    final uri = Uri.parse('${_client.baseUrl}/api/v1/functions/${Uri.encodeComponent(name)}$suffix')
        .replace(queryParameters: query?.isEmpty ?? true ? null : query);
    final request = http.Request(method, uri)
      ..headers.addAll(_client._headers(session ?? _client.currentSession))
      ..headers.addAll(headers ?? const {});
    if (body != null) request.body = body is String ? body : jsonEncode(body);

    final response = await http.Response.fromStream(await _client._http.send(request));
    final isJson = (response.headers['content-type'] ?? '').contains('json');
    final decoded = response.body.isEmpty ? null : (isJson ? jsonDecode(response.body) : response.body);

    if (response.statusCode >= 400) {
      final map = decoded is Map ? decoded : const {};
      throw CloudbaseException(
        response.statusCode,
        (map['message'] as String?) ?? 'La fonction $name a répondu ${response.statusCode}',
        code: map['code'] as String?,
      );
    }

    return decoded;
  }
}

class CloudbaseCollection {
  CloudbaseCollection._(this._client, this.name);

  final CloudbaseClient _client;
  final String name;

  String get _path => '/api/v1/db/${Uri.encodeComponent(name)}/documents';

  Future<CloudbaseDocument> add(Map<String, dynamic> data, {CloudbaseSession? session}) async =>
      CloudbaseDocument.fromJson((await _client._send('POST', _path, session: session, body: {'data': data}))['data'] as Map<String, dynamic>);

  /// Newest first, 20 per page by default.
  Future<List<CloudbaseDocument>> list({int page = 1, int perPage = 20, CloudbaseSession? session}) async {
    final data = await _client._send('GET', '$_path?page=$page&per_page=$perPage', session: session);
    return (data['data'] as List).cast<Map<String, dynamic>>().map(CloudbaseDocument.fromJson).toList();
  }

  Future<CloudbaseDocument> get(String id, {CloudbaseSession? session}) async =>
      CloudbaseDocument.fromJson((await _client._send('GET', '$_path/$id', session: session))['data'] as Map<String, dynamic>);

  /// Merges [data] into the document.
  Future<CloudbaseDocument> update(String id, Map<String, dynamic> data, {CloudbaseSession? session}) async =>
      CloudbaseDocument.fromJson((await _client._send('PATCH', '$_path/$id', session: session, body: {'data': data}))['data'] as Map<String, dynamic>);

  /// Replaces the whole document.
  Future<CloudbaseDocument> set(String id, Map<String, dynamic> data, {CloudbaseSession? session}) async =>
      CloudbaseDocument.fromJson((await _client._send('PUT', '$_path/$id', session: session, body: {'data': data}))['data'] as Map<String, dynamic>);

  Future<void> delete(String id, {CloudbaseSession? session}) => _client._send('DELETE', '$_path/$id', session: session);

  /// Each write to the collection, as it happens (like Firestore's
  /// docChanges), limited to what the security rules let the caller read.
  ///
  /// The connection is renewed on its own and resumes where it stopped: no
  /// change is lost while the app stays subscribed. A 401/403 (no session,
  /// rules) ends the stream with a [CloudbaseException].
  Stream<CloudbaseChange> watch({CloudbaseSession? session}) =>
      _events(session).where((event) => event.change != null).map((event) => event.change!);

  /// The documents (newest first, up to [limit]), sent again after every
  /// change: the Firestore `snapshots()` of a whole collection.
  ///
  /// ```dart
  /// StreamBuilder(
  ///   stream: cloudbase.collection('messages').snapshots(),
  ///   builder: (context, snapshot) => ListView(children: [
  ///     for (final doc in snapshot.data ?? []) Text(doc.data['texte']),
  ///   ]),
  /// );
  /// ```
  Stream<List<CloudbaseDocument>> snapshots({int limit = 50, CloudbaseSession? session}) {
    late StreamController<List<CloudbaseDocument>> controller;
    StreamSubscription<_StreamEvent>? subscription;
    final pending = <CloudbaseChange>[];
    List<CloudbaseDocument>? documents;

    void apply(CloudbaseChange change) {
      final list = documents!..removeWhere((doc) => doc.id == change.id);
      if (change.type != CloudbaseChangeType.deleted && change.document != null) {
        if (change.type == CloudbaseChangeType.created) {
          list.insert(0, change.document!);
        } else {
          final at = list.indexWhere((doc) => (doc.createdAt ?? DateTime(0)).isBefore(change.document!.createdAt ?? DateTime(0)));
          list.insert(at == -1 ? list.length : at, change.document!);
        }
        if (list.length > limit) list.removeRange(limit, list.length);
      }
    }

    controller = StreamController<List<CloudbaseDocument>>(
      onListen: () {
        // Listen first, then load: what changes in between is not missed.
        subscription = _events(session).listen(
          (event) async {
            if (event.change != null) {
              if (documents == null) {
                pending.add(event.change!);
              } else {
                apply(event.change!);
                controller.add(List.unmodifiable(documents!));
              }
              return;
            }
            if (documents != null) return; // a later reconnection
            try {
              documents = await list(perPage: limit, session: session);
              pending.forEach(apply);
              pending.clear();
              controller.add(List.unmodifiable(documents!));
            } catch (error, stack) {
              controller.addError(error, stack);
            }
          },
          onError: controller.addError,
          onDone: controller.close,
        );
      },
      onCancel: () => subscription?.cancel(),
    );

    return controller.stream;
  }

  /// The raw stream: a "ready" marker on each (re)connection, then changes.
  Stream<_StreamEvent> _events(CloudbaseSession? session) {
    late StreamController<_StreamEvent> controller;
    StreamSubscription<String>? lines;
    String? lastEventId;
    var closed = false;
    var failures = 0;

    Future<void> connect() async {
      while (!closed) {
        var connected = false;
        try {
          final request = http.Request('GET', Uri.parse('${_client.baseUrl}/api/v1/db/${Uri.encodeComponent(name)}/stream'))
            ..headers.addAll(_client._headers(session ?? _client.currentSession))
            ..headers['Accept'] = 'text/event-stream';
          if (lastEventId != null) request.headers['Last-Event-ID'] = lastEventId!;

          final response = await _client._http.send(request);
          if (response.statusCode >= 400) {
            final error = _client._error(await http.Response.fromStream(response));
            if (response.statusCode == 401 || response.statusCode == 403 || response.statusCode == 404) {
              controller.addError(error);
              closed = true;
              await controller.close();
              return;
            }
            throw error;
          }

          String? id;
          String? type;
          final data = StringBuffer();
          final done = Completer<void>();
          lines = response.stream.transform(utf8.decoder).transform(const LineSplitter()).listen(
            (line) {
              if (line.isEmpty) {
                if (id != null) lastEventId = id;
                if (data.isNotEmpty) {
                  final payload = jsonDecode(data.toString()) as Map<String, dynamic>;
                  if (type == 'ready') {
                    lastEventId ??= '${payload['cursor']}';
                    connected = true;
                    failures = 0;
                    controller.add(const _StreamEvent(null));
                  } else if (type == 'change') {
                    controller.add(_StreamEvent(CloudbaseChange.fromJson(payload)));
                  }
                }
                id = null;
                type = null;
                data.clear();
              } else if (line.startsWith('id:')) {
                id = line.substring(3).trim();
              } else if (line.startsWith('event:')) {
                type = line.substring(6).trim();
              } else if (line.startsWith('data:')) {
                if (data.isNotEmpty) data.write('\n');
                data.write(line.substring(5).trimLeft());
              }
            },
            onError: (Object error) => done.isCompleted ? null : done.completeError(error),
            onDone: () => done.isCompleted ? null : done.complete(),
            cancelOnError: true,
          );
          await done.future;
        } catch (_) {
          if (closed) return;
          // The server ending a live connection may surface as an error:
          // reconnect at once. Otherwise (network down, server restarting)
          // try again, more slowly each time.
          if (connected) continue;
          failures++;
          await Future<void>.delayed(Duration(seconds: failures.clamp(1, 10)));
        }
      }
    }

    controller = StreamController<_StreamEvent>(
      onListen: connect,
      onCancel: () async {
        closed = true;
        await lines?.cancel();
      },
    );

    return controller.stream;
  }
}

class _StreamEvent {
  const _StreamEvent(this.change);

  /// null: the stream (re)connected.
  final CloudbaseChange? change;
}

enum CloudbaseChangeType { created, updated, deleted }

/// One write to a collection, received in realtime.
class CloudbaseChange {
  const CloudbaseChange({required this.type, required this.id, this.document, this.at});

  factory CloudbaseChange.fromJson(Map<String, dynamic> json) => CloudbaseChange(
        type: CloudbaseChangeType.values.byName(json['type'] as String),
        id: json['id'] as String,
        document: json['document'] is Map ? CloudbaseDocument.fromJson(Map<String, dynamic>.from(json['document'] as Map)) : null,
        at: json['at'] != null ? DateTime.tryParse(json['at'] as String) : null,
      );

  final CloudbaseChangeType type;
  final String id;

  /// The document after the change; its last version for a deletion.
  final CloudbaseDocument? document;
  final DateTime? at;
}

class CloudbaseProject {
  const CloudbaseProject({required this.name, required this.services});

  factory CloudbaseProject.fromJson(Map<String, dynamic> json) => CloudbaseProject(
        name: json['name'] as String,
        services: Map<String, bool>.from(json['services'] as Map),
      );

  final String name;

  /// e.g. {auth: true, storage: true, database: false, push: false}
  final Map<String, bool> services;

  bool isEnabled(String service) => services[service] == true;
}

class CloudbaseDocument {
  const CloudbaseDocument({required this.id, required this.data, this.owner, this.createdAt, this.updatedAt});

  factory CloudbaseDocument.fromJson(Map<String, dynamic> json) => CloudbaseDocument(
        id: json['id'] as String,
        data: Map<String, dynamic>.from(json['data'] as Map),
        owner: json['owner'] as String?,
        createdAt: json['created_at'] != null ? DateTime.tryParse(json['created_at'] as String) : null,
        updatedAt: json['updated_at'] != null ? DateTime.tryParse(json['updated_at'] as String) : null,
      );

  final String id;
  final Map<String, dynamic> data;

  /// uuid of the end user who created it from an app, null if created by a server.
  final String? owner;
  final DateTime? createdAt;
  final DateTime? updatedAt;
}

class CloudbaseSession {
  const CloudbaseSession({required this.accessToken, required this.user, this.expiresAt});

  factory CloudbaseSession.fromJson(Map<String, dynamic> json) => CloudbaseSession(
        accessToken: json['access_token'] as String,
        user: json['user'] as Map<String, dynamic>,
        expiresAt: json['expires_at'] != null ? DateTime.parse(json['expires_at'] as String) : null,
      );

  final String accessToken;
  final Map<String, dynamic> user;

  List<String> get roles => ((user['roles'] as List?) ?? const []).cast<String>();

  CloudbaseSession copyWith({Map<String, dynamic>? user}) =>
      CloudbaseSession(accessToken: accessToken, user: user ?? this.user, expiresAt: expiresAt);

  /// After this date the token is refused: call refreshSession() before.
  final DateTime? expiresAt;

  bool get isExpired => expiresAt != null && DateTime.now().isAfter(expiresAt!);
}

class CloudbaseSignUpResult {
  const CloudbaseSignUpResult({required this.verificationRequired, this.session, this.debugCode});

  /// True when a verification code was e-mailed and must be passed to verifyEmail().
  final bool verificationRequired;

  /// Present only when the project does not require e-mail verification.
  final CloudbaseSession? session;

  /// The verification code, returned only by a local Cloudbase server (debug).
  final String? debugCode;
}

class CloudbaseException implements Exception {
  const CloudbaseException(this.statusCode, this.message, {this.code});

  final int statusCode;
  final String message;

  /// Stable machine-readable code: invalid_credentials, email_not_verified,
  /// email_taken, weak_password, invalid_code, provider_disabled, too_many_requests,
  /// rules_denied, rules_expired, account_disabled…
  final String? code;

  @override
  String toString() => 'CloudbaseException($statusCode, ${code ?? '-'}): $message';
}
