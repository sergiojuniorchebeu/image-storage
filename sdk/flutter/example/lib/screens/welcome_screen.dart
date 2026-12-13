import 'package:flutter/material.dart';

import '../widgets/common.dart';
import '../widgets/dev_tools.dart';
import 'settings_screen.dart';
import 'sign_in_screen.dart';
import 'sign_up_screen.dart';

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(actions: const [DevTools()]),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(color: scheme.primary, borderRadius: BorderRadius.circular(20)),
                      child: Icon(Icons.bolt, size: 40, color: scheme.onPrimary),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text('Bienvenue', textAlign: TextAlign.center, style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  Text(
                    'App de démonstration branchée sur votre backend Cloudbase.',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyLarge?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                  const SizedBox(height: 40),
                  if (!state.configured) ...[
                    Card(
                      color: scheme.tertiaryContainer,
                      child: ListTile(
                        leading: Icon(Icons.settings_ethernet, color: scheme.onTertiaryContainer),
                        title: Text('Configuration requise', style: TextStyle(color: scheme.onTertiaryContainer, fontWeight: FontWeight.w600)),
                        subtitle: Text('Indiquez l’URL et la clé projet, ou lancez l’app avec --dart-define-from-file=.env.', style: TextStyle(color: scheme.onTertiaryContainer)),
                        trailing: Icon(Icons.chevron_right, color: scheme.onTertiaryContainer),
                        onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SettingsScreen())),
                      ),
                    ),
                    const SizedBox(height: 20),
                  ],
                  FilledButton(
                    style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                    onPressed: state.configured ? () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SignUpScreen())) : null,
                    child: const Text('Créer un compte'),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                    onPressed: state.configured ? () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SignInScreen())) : null,
                    child: const Text('J’ai déjà un compte'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
