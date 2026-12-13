import 'package:flutter/material.dart';

import '../auth_actions.dart';
import '../widgets/auth_layout.dart';
import '../widgets/common.dart';
import 'sign_in_screen.dart';

class SignUpScreen extends StatefulWidget {
  const SignUpScreen({super.key});

  @override
  State<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends State<SignUpScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _hidden = true;

  @override
  void dispose() {
    for (final c in [_name, _email, _password]) {
      c.dispose();
    }
    super.dispose();
  }

  String? get _nameOrNull => _name.text.trim().isEmpty ? null : _name.text.trim();

  bool _needEmail() {
    if (_email.text.trim().contains('@')) return true;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Saisissez votre e-mail.'), behavior: SnackBarBehavior.floating));
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;

    return AuthLayout(
      title: 'Créer un compte',
      subtitle: 'Un code de confirmation peut vous être envoyé par e-mail.',
      children: [
        Field(controller: _name, label: 'Nom (facultatif)'),
        const SizedBox(height: 12),
        Field(controller: _email, label: 'E-mail', keyboardType: TextInputType.emailAddress),
        const SizedBox(height: 12),
        TextField(
          controller: _password,
          obscureText: _hidden,
          decoration: InputDecoration(
            labelText: 'Mot de passe',
            border: const OutlineInputBorder(),
            isDense: true,
            suffixIcon: IconButton(icon: Icon(_hidden ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _hidden = !_hidden)),
          ),
        ),
        const SizedBox(height: 20),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          onPressed: busy
              ? null
              : () {
                  if (_needEmail()) {
                    AuthActions.signUpWithPassword(context, email: _email.text.trim(), password: _password.text, name: _nameOrNull);
                  }
                },
          child: const Text('Créer mon compte'),
        ),
        AlternativeSignIn(
          passkeyLabel: 'S’inscrire avec une passkey',
          onPasskey: () {
            if (_needEmail()) AuthActions.signUpWithPasskey(context, email: _email.text.trim(), name: _nameOrNull);
          },
        ),
        const SizedBox(height: 24),
        TextButton(
          onPressed: () => Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => const SignInScreen())),
          child: const Text('Déjà un compte ? Se connecter'),
        ),
      ],
    );
  }
}
