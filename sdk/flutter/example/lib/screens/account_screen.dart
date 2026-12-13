import 'package:flutter/material.dart';

import '../auth_actions.dart';
import '../widgets/common.dart';
import '../widgets/data_sections.dart';
import 'articles_screen.dart';
import 'manage_account_screen.dart';
import '../widgets/dev_tools.dart';

/// Signed-in home: profile from /auth/me, session, passkeys, sign-out.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  Map<String, dynamic>? _profile;
  List<Map<String, dynamic>> _passkeys = [];
  final _notes = GlobalKey<NotesSectionState>();
  final _files = GlobalKey<FilesSectionState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _reload());
  }

  Future<void> _reload() async {
    final state = AppScope.of(context);
    final session = state.session;
    if (session == null) return;

    await state.run('Profil', () async {
      final profile = await state.client.me();
      if (mounted) setState(() => _profile = profile);
      return profile;
    });
    await state.run('Passkeys', () async {
      final list = await state.client.listPasskeys();
      if (mounted) setState(() => _passkeys = list);
      return list;
    });
    await _notes.currentState?.reload();
    await _files.currentState?.reload();
  }

  String _date(DateTime? value) {
    if (value == null) return '—';
    final d = value.toLocal();
    String two(int n) => n.toString().padLeft(2, '0');

    return '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}';
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final session = state.session!;
    final user = _profile ?? session.user;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final email = '${user['email']}';
    final name = user['name'] as String?;
    final verified = user['email_verified_at'] != null;

    return Scaffold(
      appBar: AppBar(title: const Text('Mon compte'), actions: const [DevTools()]),
      body: RefreshIndicator(
        onRefresh: _reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (state.busy) const LinearProgressIndicator(minHeight: 2),
            const SizedBox(height: 8),
            Center(
              child: CircleAvatar(
                radius: 40,
                backgroundColor: scheme.primaryContainer,
                child: Text((name ?? email).characters.first.toUpperCase(), style: TextStyle(fontSize: 32, color: scheme.onPrimaryContainer)),
              ),
            ),
            const SizedBox(height: 12),
            Text(name ?? email, textAlign: TextAlign.center, style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
            if (name != null) Text(email, textAlign: TextAlign.center, style: theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
            const SizedBox(height: 8),
            Center(
              child: Wrap(
                spacing: 6,
                runSpacing: 6,
                alignment: WrapAlignment.center,
                children: [
                  Chip(
                    avatar: Icon(verified ? Icons.verified : Icons.pending, size: 18, color: verified ? Colors.green : scheme.tertiary),
                    label: Text(verified ? 'E-mail vérifié' : 'E-mail non vérifié'),
                  ),
                  for (final role in ((user['roles'] as List?) ?? const []).cast<String>())
                    Chip(avatar: const Icon(Icons.shield_outlined, size: 16), label: Text(role)),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Column(
                children: [
                  ListTile(leading: const Icon(Icons.badge_outlined), title: const Text('Identifiant'), subtitle: SelectableText('${user['uuid']}')),
                  ListTile(leading: const Icon(Icons.schedule), title: const Text('Session valable jusqu’au'), subtitle: Text(_date(session.expiresAt))),
                  ListTile(
                    leading: const Icon(Icons.autorenew),
                    title: const Text('Rafraîchir la session'),
                    subtitle: const Text('Nouveau jeton, l’ancien est révoqué'),
                    onTap: () => runAndReport(context, 'Rafraîchissement', () async {
                      final fresh = await state.client.refreshSession();
                      state.setSession(fresh);
                      return fresh;
                    }, success: 'Session rafraîchie.'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Card(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ListTile(
                    leading: const Icon(Icons.fingerprint),
                    title: const Text('Passkeys'),
                    subtitle: Text(_passkeys.isEmpty ? 'Aucune passkey sur ce compte' : '${_passkeys.length} passkey(s)'),
                    trailing: TextButton(
                      onPressed: state.busy
                          ? null
                          : () async {
                              if (await AuthActions.addPasskey(context)) await _reload();
                            },
                      child: const Text('Ajouter'),
                    ),
                  ),
                  for (final passkey in _passkeys)
                    ListTile(
                      dense: true,
                      contentPadding: const EdgeInsets.only(left: 72, right: 8),
                      title: Text((passkey['name'] as String?) ?? 'Passkey'),
                      subtitle: Text(passkey['backed_up'] == true ? 'Synchronisée' : 'Sur cet appareil'),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () async {
                          final ok = await runAndReport(context, 'Suppression de la passkey', () => state.client.deletePasskey(passkey['uuid'] as String), success: 'Passkey supprimée.');
                          if (ok) await _reload();
                        },
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Card(
              child: ListTile(
                leading: const Icon(Icons.manage_accounts_outlined),
                title: const Text('Gérer mon compte'),
                subtitle: const Text('Nom, e-mail, mot de passe, suppression du compte'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () async {
                  await Navigator.of(context).push(MaterialPageRoute(builder: (_) => ManageAccountScreen(user: user)));
                  if (mounted && state.session != null) await _reload();
                },
              ),
            ),
            const SizedBox(height: 8),
            Card(
              child: ListTile(
                leading: const Icon(Icons.article_outlined),
                title: const Text('Articles · Database + Storage'),
                subtitle: const Text('Texte dans une collection, image dans Storage, reliés par cover.file_id'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ArticlesScreen())),
              ),
            ),
            const SizedBox(height: 8),
            NotesSection(key: _notes),
            const SizedBox(height: 8),
            FilesSection(key: _files),
            const SizedBox(height: 24),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48), foregroundColor: scheme.error),
              onPressed: () async {
                await state.run('Déconnexion', () => state.client.signOut());
                state.setSession(null);
              },
              icon: const Icon(Icons.logout),
              label: const Text('Se déconnecter'),
            ),
          ],
        ),
      ),
    );
  }
}
