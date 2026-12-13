import 'package:flutter/material.dart';

import '../auth_actions.dart';
import 'common.dart';
import 'dev_tools.dart';

/// Shared frame of the sign-up / sign-in screens.
class AuthLayout extends StatelessWidget {
  const AuthLayout({super.key, required this.title, required this.subtitle, required this.children});

  final String title;
  final String subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final busy = AppScope.of(context).busy;

    return Scaffold(
      appBar: AppBar(actions: const [DevTools()]),
      body: SafeArea(
        child: Column(
          children: [
            if (busy) const LinearProgressIndicator(minHeight: 2),
            Expanded(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(24, 8, 24, 32),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(title, style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 6),
                        Text(subtitle, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                        const SizedBox(height: 28),
                        ...children,
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "ou" separator followed by passkey / Google / GitHub buttons.
class AlternativeSignIn extends StatelessWidget {
  const AlternativeSignIn({super.key, required this.onPasskey, required this.passkeyLabel});

  final VoidCallback? onPasskey;
  final String passkeyLabel;

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 24),
        Row(
          children: [
            const Expanded(child: Divider()),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text('ou', style: Theme.of(context).textTheme.bodySmall)),
            const Expanded(child: Divider()),
          ],
        ),
        const SizedBox(height: 24),
        OutlinedButton.icon(onPressed: busy ? null : onPasskey, icon: const Icon(Icons.fingerprint), label: Text(passkeyLabel)),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: busy ? null : () => AuthActions.withProvider(context, 'google'),
          icon: const Icon(Icons.g_mobiledata, size: 28),
          label: const Text('Continuer avec Google'),
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: busy ? null : () => AuthActions.withProvider(context, 'github'),
          icon: const Icon(Icons.code),
          label: const Text('Continuer avec GitHub'),
        ),
      ],
    );
  }
}
