import 'package:flutter/material.dart';

import '../auth_actions.dart';
import '../widgets/auth_layout.dart';
import '../widgets/common.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.email = ''});

  final String email;

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  late final _email = TextEditingController(text: widget.email);
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _codeSent = false;

  @override
  void dispose() {
    for (final c in [_email, _code, _password]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _sendCode() async {
    final state = AppScope.of(context);
    String? debug;
    final ok = await runAndReport(
      context,
      'Code de réinitialisation',
      () async => debug = await state.client.forgotPassword(email: _email.text.trim()),
      success: 'Si un compte existe, un code a été envoyé.',
    );
    if (ok && mounted) {
      setState(() {
        _codeSent = true;
        if (debug != null) _code.text = debug!;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;

    return AuthLayout(
      title: 'Mot de passe oublié',
      subtitle: _codeSent
          ? 'Saisissez le code reçu et votre nouveau mot de passe. Vos sessions et passkeys seront révoquées.'
          : 'Recevez un code par e-mail pour choisir un nouveau mot de passe.',
      children: [
        Field(controller: _email, label: 'E-mail', keyboardType: TextInputType.emailAddress),
        const SizedBox(height: 16),
        if (!_codeSent)
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            onPressed: busy ? null : _sendCode,
            child: const Text('Envoyer le code'),
          )
        else ...[
          Field(controller: _code, label: 'Code à 6 chiffres', keyboardType: TextInputType.number),
          const SizedBox(height: 12),
          Field(controller: _password, label: 'Nouveau mot de passe', obscure: true),
          const SizedBox(height: 16),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            onPressed: busy
                ? null
                : () => AuthActions.resetPassword(context, email: _email.text.trim(), code: _code.text.trim(), password: _password.text),
            child: const Text('Changer le mot de passe'),
          ),
          TextButton(onPressed: busy ? null : _sendCode, child: const Text('Renvoyer un code')),
        ],
      ],
    );
  }
}
