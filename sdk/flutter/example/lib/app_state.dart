import 'dart:convert';
import 'dart:io' show Platform;

import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:passkeys/types.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// One line of the activity log shown in the app.
class LogEntry {
  LogEntry(this.ok, this.title, [this.detail]) : at = DateTime.now();

  final bool ok;
  final String title;
  final String? detail;
  final DateTime at;
}

/// Settings, Cloudbase client, current session and activity log.
class AppState extends ChangeNotifier {
  static const _baseUrlKey = 'cloudbase.baseUrl';
  static const _projectKeyKey = 'cloudbase.projectKey';

  /// From the .env: passed with `--dart-define-from-file=.env`, or else read
  /// from the .env bundled as an asset (IDE Run button, hot restart…).
  static String envUrl = const String.fromEnvironment('CLOUDBASE_URL');
  static String envProjectKey = const String.fromEnvironment('CLOUDBASE_PROJECT_KEY');

  /// Tests turn this off to start without any configuration.
  static bool readBundledEnv = true;

  static Future<void> _readEnvAsset() async {
    if (!readBundledEnv || (envUrl.isNotEmpty && envProjectKey.isNotEmpty)) return;
    try {
      final values = <String, String>{};
      for (final line in (await rootBundle.loadString('.env')).split('\n')) {
        final trimmed = line.trim();
        final eq = trimmed.indexOf('=');
        if (trimmed.startsWith('#') || eq < 1) continue;
        values[trimmed.substring(0, eq).trim()] = trimmed.substring(eq + 1).split(' #').first.trim().replaceAll(RegExp('^["\']|["\']\$'), '');
      }
      if (envUrl.isEmpty) envUrl = values['CLOUDBASE_URL'] ?? '';
      if (envProjectKey.isEmpty) envProjectKey = values['CLOUDBASE_PROJECT_KEY'] ?? '';
    } catch (_) {
      // No .env bundled: the Settings screen is used instead.
    }
  }

  /// Default server address: the Android emulator reaches the host machine
  /// through 10.0.2.2, the iOS simulator through localhost.
  static String get defaultBaseUrl => envUrl.isNotEmpty
      ? forDevice(envUrl)
      : !kIsWeb && Platform.isAndroid
          ? 'http://10.0.2.2:8000'
          : 'http://localhost:8000';

  /// On the Android emulator, 127.0.0.1 is the emulator itself: the host
  /// machine (where the server runs) is 10.0.2.2.
  static String forDevice(String url) {
    final uri = Uri.tryParse(url);
    if (kIsWeb || !Platform.isAndroid || uri == null || !['127.0.0.1', 'localhost'].contains(uri.host)) return url;
    return uri.replace(host: '10.0.2.2').toString();
  }

  String baseUrl = defaultBaseUrl;
  String projectKey = '';
  CloudbaseSession? session;
  bool busy = false;
  final List<LogEntry> logs = [];

  bool get configured => baseUrl.isNotEmpty && projectKey.startsWith('pk_live_');

  /// One client for the whole app: it keeps the session after sign-in.
  CloudbaseClient client = CloudbaseClient(baseUrl: defaultBaseUrl, projectKey: '');

  Future<void> load() async {
    await _readEnvAsset();
    final prefs = await SharedPreferences.getInstance();
    // The .env wins when the app is started with it; Settings otherwise.
    baseUrl = envUrl.isNotEmpty ? defaultBaseUrl : prefs.getString(_baseUrlKey) ?? defaultBaseUrl;
    projectKey = envProjectKey.isNotEmpty ? envProjectKey : prefs.getString(_projectKeyKey) ?? '';
    _rebuildClient();
    notifyListeners();
  }

  Future<void> saveSettings({required String baseUrl, required String projectKey}) async {
    this.baseUrl = baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    this.projectKey = projectKey.trim();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_baseUrlKey, this.baseUrl);
    await prefs.setString(_projectKeyKey, this.projectKey);
    _rebuildClient();
    notifyListeners();
  }

  void _rebuildClient() {
    client = CloudbaseClient(baseUrl: baseUrl, projectKey: projectKey)..currentSession = session;
  }

  void setSession(CloudbaseSession? value) {
    session = value;
    client.currentSession = value;
    notifyListeners();
  }

  void log(bool ok, String title, [Object? detail]) {
    logs.insert(0, LogEntry(ok, title, detail == null ? null : _pretty(detail)));
    notifyListeners();
  }

  void clearLogs() {
    logs.clear();
    notifyListeners();
  }

  /// Runs an action, logs its outcome and turns errors into readable text.
  /// Returns null on success, the error message otherwise.
  Future<String?> run(String label, Future<Object?> Function() action) async {
    busy = true;
    notifyListeners();
    try {
      final result = await action();
      log(true, label, result);
      return null;
    } on CloudbaseException catch (e) {
      final message = '${e.message}${e.code != null ? ' (${e.code})' : ''}';
      log(false, '$label : erreur ${e.statusCode}', message);
      return message;
    } on PasskeyAuthCancelledException {
      log(false, '$label : annulé', 'Opération annulée sur l’appareil.');
      return 'Opération annulée.';
    } on NoCredentialsAvailableException {
      const hint = 'Aucune passkey de ce projet sur cet appareil. Créez-en une d’abord.';
      log(false, '$label : aucune passkey', hint);
      return hint;
    } on DomainNotAssociatedException catch (e) {
      const hint = 'Le domaine des passkeys n’est pas associé à l’app (fichiers .well-known / Associated Domains).';
      log(false, '$label : domaine non associé', '${e.message ?? ''}\n$hint');
      return hint;
    } on StateError catch (e) {
      log(false, label, e.message);
      return e.message;
    } catch (e) {
      log(false, '$label : erreur', e.toString());
      return e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  static String _pretty(Object value) {
    if (value is String) return value;
    if (value is CloudbaseSession) {
      return _pretty({'user': value.user, 'expires_at': value.expiresAt?.toIso8601String(), 'access_token': '${value.accessToken.substring(0, 12)}…'});
    }
    try {
      return const JsonEncoder.withIndent('  ').convert(value);
    } catch (_) {
      return value.toString();
    }
  }
}
