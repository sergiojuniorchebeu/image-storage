import 'package:flutter/material.dart';

import '../widgets/common.dart';

/// The signed-in user manages their own account: name, e-mail, password,
/// and deleting the account (an App Store requirement for apps with sign-up).
class ManageAccountScreen extends StatefulWidget {
  const ManageAccountScreen({super.key, required this.user});

  final Map<String, dynamic> user;

  @override
  State<ManageAccountScreen> createState() => _ManageAccountScreenState();
}

class _ManageAccountScreenState extends State<ManageAccountScreen> {
  late Map<String, dynamic> _user = widget.user;
  late final _name = TextEditingController(text: widget.user['name'] as String? ?? '');
  final _email = TextEditingController();
  final _currentPassword = TextEditingController();
  final _newPassword = TextEditingController();
  final _deletePassword = TextEditingController();

  bool get _hasPassword => _user['has_password'] == true;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _currentPassword.dispose();
    _newPassword.dispose();
    _deletePassword.dispose();
    super.dispose();
  }

  Future<void> _saveName() async {
    final state = AppScope.of(context);
    await runAndReport(context, 'Mise à jour du profil', () async {
      final user = await state.client.updateProfile(name: _name.text.trim().isEmpty ? null : _name.text.trim());
      state.setSession(state.client.currentSession);
      if (mounted) setState(() => _user = user);
      return user;
    }, success: 'Profil enregistré.');
  }

  Future<void> _changeEmail() async {
    final email = _email.text.trim();
    if (email.isEmpty) return;
    final state = AppScope.of(context);
    String? debugCode;

    final sent = await runAndReport(context, 'Changement d’adresse', () async {
      debugCode = await state.client.requestEmailChange(email);
      return 'Code envoyé à $email';
    });
    if (!sent || !mounted) return;

    final code = await askCode(context, prefill: debugCode, title: 'Code reçu sur $email');
    if (code == null || !mounted) return;

    await runAndReport(context, 'Confirmation de l’adresse', () async {
      final user = await state.client.confirmEmailChange(code);
      state.setSession(state.client.currentSession);
      if (mounted) {
        setState(() => _user = user);
        _email.clear();
      }
      return user;
    }, success: 'Adresse modifiée. L’ancienne a été prévenue.');
  }

  Future<void> _changePassword() async {
    final state = AppScope.of(context);
    final ok = await runAndReport(context, _hasPassword ? 'Changement de mot de passe' : 'Ajout d’un mot de passe', () async {
      final user = await state.client.changePassword(
        currentPassword: _hasPassword ? _currentPassword.text : null,
        newPassword: _newPassword.text,
      );
      if (mounted) setState(() => _user = user);
      return user;
    }, success: 'Mot de passe enregistré. Vos autres sessions ont été fermées.');
    if (ok) {
      _currentPassword.clear();
      _newPassword.clear();
    }
  }

  Future<void> _delete() async {
    // Owned by the State: the dialog still builds it while it closes.
    final password = _deletePassword..clear();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: Icon(Icons.warning_amber, color: Theme.of(context).colorScheme.error),
        title: const Text('Supprimer mon compte ?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Votre compte, vos fichiers et vos documents seront supprimés définitivement.'),
            if (_hasPassword) ...[
              const SizedBox(height: 16),
              Field(controller: password, label: 'Mot de passe', obscure: true),
            ],
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Annuler')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.error),
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Supprimer'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final state = AppScope.of(context);
    final navigator = Navigator.of(context);
    final ok = await runAndReport(context, 'Suppression du compte', () => state.client.deleteAccount(password: _hasPassword ? password.text : null),
        success: 'Compte supprimé.');
    if (ok) {
      state.setSession(null);
      navigator.popUntil((route) => route.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Gérer mon compte')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (busy) const LinearProgressIndicator(minHeight: 2),
          SectionCard(
            title: 'Profil',
            children: [
              Field(controller: _name, label: 'Nom affiché'),
              FilledButton.tonal(onPressed: busy ? null : _saveName, child: const Text('Enregistrer')),
            ],
          ),
          SectionCard(
            title: 'Adresse e-mail',
            subtitle: 'Actuelle : ${_user['email']}. Un code est envoyé à la nouvelle adresse pour la confirmer.',
            children: [
              Field(controller: _email, label: 'Nouvelle adresse', keyboardType: TextInputType.emailAddress),
              FilledButton.tonal(onPressed: busy ? null : _changeEmail, child: const Text('Recevoir un code')),
            ],
          ),
          SectionCard(
            title: _hasPassword ? 'Mot de passe' : 'Ajouter un mot de passe',
            subtitle: _hasPassword
                ? 'Vos autres appareils seront déconnectés.'
                : 'Vous vous connectez sans mot de passe (code, Google, passkey). Ajoutez-en un si vous le souhaitez.',
            children: [
              if (_hasPassword) Field(controller: _currentPassword, label: 'Mot de passe actuel', obscure: true),
              Field(controller: _newPassword, label: 'Nouveau mot de passe', obscure: true),
              FilledButton.tonal(onPressed: busy ? null : _changePassword, child: const Text('Enregistrer')),
            ],
          ),
          Card(
            color: scheme.errorContainer.withValues(alpha: 0.4),
            child: ListTile(
              leading: Icon(Icons.delete_forever_outlined, color: scheme.error),
              title: Text('Supprimer mon compte', style: TextStyle(color: scheme.error, fontWeight: FontWeight.w600)),
              subtitle: const Text('Compte, fichiers et documents, définitivement.'),
              onTap: busy ? null : _delete,
            ),
          ),
        ],
      ),
    );
  }
}
