import 'package:flutter/material.dart';

import '../auth_actions.dart';
import '../widgets/auth_layout.dart';
import '../widgets/common.dart';
import 'forgot_password_screen.dart';
import 'sign_up_screen.dart';

class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key});

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _hidden = true;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  bool _needEmail() {
    if (_email.text.trim().contains('@')) return true;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Saisissez votre e-mail.'), behavior: SnackBarBehavior.floating));
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;

    return AuthLayout(
      title: 'Se connecter',
      subtitle: 'Avec votre mot de passe, un code par e-mail, une passkey ou un compte Google / GitHub.',
      children: [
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
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ForgotPasswordScreen(email: _email.text.trim()))),
            child: const Text('Mot de passe oublié ?'),
          ),
        ),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          onPressed: busy
              ? null
              : () {
                  if (_needEmail()) AuthActions.signInWithPassword(context, email: _email.text.trim(), password: _password.text);
                },
          child: const Text('Se connecter'),
        ),
        const SizedBox(height: 10),
        TextButton.icon(
          onPressed: busy
              ? null
              : () {
                  if (_needEmail()) AuthActions.signInWithCode(context, email: _email.text.trim());
                },
          icon: const Icon(Icons.mark_email_unread_outlined),
          label: const Text('Recevoir un code par e-mail (sans mot de passe)'),
        ),
        AlternativeSignIn(
          passkeyLabel: 'Se connecter avec une passkey',
          onPasskey: () => AuthActions.signInWithPasskey(context),
        ),
        const SizedBox(height: 24),
        TextButton(
          onPressed: () => Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => const SignUpScreen())),
          child: const Text('Pas encore de compte ? Créer un compte'),
        ),
      ],
    );
  }
}
