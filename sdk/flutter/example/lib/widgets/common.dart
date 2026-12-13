import 'package:flutter/material.dart';

import '../app_state.dart';

/// Gives every screen access to the shared [AppState].
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);

  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
}

/// A titled block of related actions.
class SectionCard extends StatelessWidget {
  const SectionCard({super.key, required this.title, this.subtitle, required this.children});

  final String title;
  final String? subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(title, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
            if (subtitle != null) ...[
              const SizedBox(height: 4),
              Text(subtitle!, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
            ],
            const SizedBox(height: 16),
            ...children.expand((w) => [w, const SizedBox(height: 12)]).take(children.length * 2 - 1),
          ],
        ),
      ),
    );
  }
}

/// Text field with sensible defaults.
class Field extends StatelessWidget {
  const Field({
    super.key,
    required this.controller,
    required this.label,
    this.obscure = false,
    this.keyboardType,
    this.hint,
  });

  final TextEditingController controller;
  final String label;
  final bool obscure;
  final TextInputType? keyboardType;
  final String? hint;

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        obscureText: obscure,
        keyboardType: keyboardType,
        autocorrect: false,
        enableSuggestions: !obscure,
        decoration: InputDecoration(labelText: label, hintText: hint, border: const OutlineInputBorder(), isDense: true),
      );
}

/// Runs an action through [AppState.run]; errors are shown in a snackbar,
/// successes only when [success] is given. Returns true on success.
Future<bool> runAndReport(BuildContext context, String label, Future<Object?> Function() action, {String? success}) async {
  final state = AppScope.of(context);
  final messenger = ScaffoldMessenger.of(context);
  final errorColor = Theme.of(context).colorScheme.error;
  final error = await state.run(label, action);

  if (error != null || success != null) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(error ?? success!),
        backgroundColor: error == null ? null : errorColor,
        behavior: SnackBarBehavior.floating,
      ));
  }

  return error == null;
}

/// Asks for a 6-digit code, pre-filled with the local debug code if any.
Future<String?> askCode(BuildContext context, {String? prefill, String title = 'Code reçu par e-mail'}) {
  final controller = TextEditingController(text: prefill ?? '');

  return showDialog<String>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (prefill != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text('Prérempli avec le code renvoyé par le serveur local.', style: Theme.of(context).textTheme.bodySmall),
            ),
          TextField(
            controller: controller,
            autofocus: true,
            keyboardType: TextInputType.number,
            maxLength: 6,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 24, letterSpacing: 8, fontFamily: 'monospace'),
            decoration: const InputDecoration(border: OutlineInputBorder(), counterText: ''),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Annuler')),
        FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: const Text('Valider')),
      ],
    ),
  );
}
