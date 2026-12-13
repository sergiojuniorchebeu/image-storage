import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:flutter/material.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import 'package:passkeys/authenticator.dart';
import 'package:passkeys/types.dart';

import 'widgets/common.dart';

/// Every Cloudbase sign-in flow used by the screens. Each returns true once a
/// session is open; the root then shows the account screen.
class AuthActions {
  static const oauthScheme = 'cloudbaseexample';
  static const oauthRedirect = '$oauthScheme://callback';

  static final _passkeys = PasskeyAuthenticator();

  /// Back to the root route, which now shows the signed-in account.
  static void _done(BuildContext context, bool ok) {
    if (ok && context.mounted) Navigator.of(context).popUntil((route) => route.isFirst);
  }

  static Future<void> signUpWithPassword(BuildContext context, {required String email, required String password, String? name}) async {
    final ok = await runAndReport(context, 'Inscription', () async {
      final state = AppScope.of(context);
      final result = await state.client.signUp(email: email, password: password, name: name);

      if (result.session != null) {
        state.setSession(result.session);
        return result.session;
      }
      if (!context.mounted) return null;

      final code = await askCode(context, prefill: result.debugCode, title: 'Confirmez votre e-mail');
      if (code == null || code.isEmpty) throw StateError('Compte créé : confirmez votre e-mail pour vous connecter.');

      final session = await state.client.verifyEmail(email: email, code: code);
      state.setSession(session);
      return session;
    });
    if (context.mounted) _done(context, ok && AppScope.of(context).session != null);
  }

  static Future<void> signInWithPassword(BuildContext context, {required String email, required String password}) async {
    final ok = await runAndReport(context, 'Connexion', () async {
      final state = AppScope.of(context);
      try {
        final session = await state.client.signIn(email: email, password: password);
        state.setSession(session);
        return session;
      } on CloudbaseException catch (e) {
        if (e.code != 'email_not_verified' || !context.mounted) rethrow;

        // Account exists but its e-mail is not confirmed yet: confirm it now.
        final debug = await state.client.resendVerification(email: email);
        if (!context.mounted) rethrow;
        final code = await askCode(context, prefill: debug, title: 'Confirmez votre e-mail');
        if (code == null || code.isEmpty) rethrow;
        final session = await state.client.verifyEmail(email: email, code: code);
        state.setSession(session);
        return session;
      }
    });
    if (context.mounted) _done(context, ok);
  }

  static Future<void> signInWithCode(BuildContext context, {required String email}) async {
    final ok = await runAndReport(context, 'Connexion par code', () async {
      final state = AppScope.of(context);
      final debug = await state.client.requestOtp(email: email);
      if (!context.mounted) return null;

      final code = await askCode(context, prefill: debug);
      if (code == null || code.isEmpty) throw StateError('Connexion annulée.');

      final session = await state.client.verifyOtp(email: email, code: code);
      state.setSession(session);
      return session;
    });
    if (context.mounted) _done(context, ok);
  }

  static Future<bool> resetPassword(BuildContext context, {required String email, required String code, required String password}) async {
    final ok = await runAndReport(context, 'Nouveau mot de passe', () async {
      final state = AppScope.of(context);
      final session = await state.client.resetPassword(email: email, code: code, password: password);
      state.setSession(session);
      return session;
    }, success: 'Mot de passe modifié. Vous êtes connecté.');
    if (context.mounted) _done(context, ok);

    return ok;
  }

  static Future<void> withProvider(BuildContext context, String provider) async {
    final ok = await runAndReport(context, 'Connexion $provider', () async {
      final state = AppScope.of(context);
      final pkce = CloudbasePkce.generate();
      final url = state.client.oauthUrl(provider: provider, redirectTo: oauthRedirect, pkce: pkce);

      final result = await FlutterWebAuth2.authenticate(url: url.toString(), callbackUrlScheme: oauthScheme);
      final params = Uri.parse(result).queryParameters;
      if (params['error'] != null) {
        throw CloudbaseException(400, params['error_description'] ?? params['error']!, code: params['error']);
      }

      final session = await state.client.exchangeOAuthCode(code: params['code']!, pkce: pkce);
      state.setSession(session);
      return session;
    });
    if (context.mounted) _done(context, ok);
  }

  static Future<void> signUpWithPasskey(BuildContext context, {required String email, String? name}) async {
    final ok = await runAndReport(context, 'Inscription par passkey', () async {
      final state = AppScope.of(context);
      final challenge = await state.client.passkeySignUpOptions(email: email, name: name);

      String? code;
      if (challenge.verificationRequired) {
        if (!context.mounted) return null;
        code = await askCode(context, prefill: challenge.debugCode, title: 'Confirmez votre e-mail');
        if (code == null || code.isEmpty) throw StateError('Inscription annulée.');
      }

      final credential = await _passkeys.register(RegisterRequestType.fromJson(challenge.options));
      final session = await state.client.signUpWithPasskey(
        challengeId: challenge.challengeId,
        credential: credential.toJson(),
        code: code,
        passkeyName: 'App de démo',
      );
      state.setSession(session);
      return session;
    });
    if (context.mounted) _done(context, ok);
  }

  static Future<void> signInWithPasskey(BuildContext context) async {
    final ok = await runAndReport(context, 'Connexion par passkey', () async {
      final state = AppScope.of(context);
      final challenge = await state.client.passkeyLoginOptions();
      final assertion = await _passkeys.authenticate(AuthenticateRequestType.fromJson(challenge.options));
      final session = await state.client.signInWithPasskey(challengeId: challenge.challengeId, credential: assertion.toJson());
      state.setSession(session);
      return session;
    });
    if (context.mounted) _done(context, ok);
  }

  /// Adds a passkey to the signed-in account.
  static Future<bool> addPasskey(BuildContext context) => runAndReport(context, 'Ajout d’une passkey', () async {
        final state = AppScope.of(context);
        final challenge = await state.client.passkeyRegistrationOptions();
        final credential = await _passkeys.register(RegisterRequestType.fromJson(challenge.options));
        return state.client.registerPasskey(challengeId: challenge.challengeId, credential: credential.toJson(), name: 'Ajoutée depuis l’app');
      }, success: 'Passkey ajoutée.');
}
