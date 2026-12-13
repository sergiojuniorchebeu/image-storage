import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:flutter/material.dart';

import '../widgets/common.dart';

/// Server address and public key, saved on the device.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late final TextEditingController _url;
  late final TextEditingController _key;
  String? _status;
  bool _testing = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.of(context);
    _url = TextEditingController(text: state.baseUrl);
    _key = TextEditingController(text: state.projectKey);
  }

  @override
  void dispose() {
    _url.dispose();
    _key.dispose();
    super.dispose();
  }

  /// Calls /project: proves the server is reachable and the key accepted,
  /// and lists the services switched on in the console.
  Future<void> _test() async {
    setState(() {
      _testing = true;
      _status = null;
    });
    final client = CloudbaseClient(baseUrl: _url.text.trim(), projectKey: _key.text.trim());
    String status;
    try {
      final project = await client.project();
      final on = project.services.entries.where((e) => e.value).map((e) => e.key).join(', ');
      status = '✅ Projet « ${project.name} » · services actifs : ${on.isEmpty ? 'aucun' : on}';
    } on CloudbaseException catch (e) {
      status = '❌ ${e.statusCode} : ${e.message}';
    } catch (e) {
      status = '❌ Serveur injoignable : $e';
    }
    if (mounted) {
      setState(() {
        _testing = false;
        _status = status;
      });
    }
  }

  Future<void> _save() async {
    await AppScope.of(context).saveSettings(baseUrl: _url.text, projectKey: _key.text);
    if (mounted) Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    const presets = {
      'Émulateur Android': 'http://10.0.2.2:8000',
      'Simulateur iOS': 'http://localhost:8000',
    };

    return Scaffold(
      appBar: AppBar(title: const Text('Réglages')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SectionCard(
            title: 'Serveur Cloudbase',
            subtitle: 'Sur un vrai téléphone : php artisan serve --host=0.0.0.0, puis l’IP de votre Mac (même Wi-Fi), ou l’URL https d’un tunnel.',
            children: [
              Field(controller: _url, label: 'URL du serveur', keyboardType: TextInputType.url, hint: 'http://192.168.1.20:8000'),
              Wrap(
                spacing: 8,
                children: [
                  for (final entry in presets.entries)
                    ActionChip(label: Text(entry.key), onPressed: () => setState(() => _url.text = entry.value)),
                ],
              ),
            ],
          ),
          SectionCard(
            title: 'Clé projet (CLOUDBASE_PROJECT_KEY)',
            subtitle: 'Console Cloudbase → Clés API. Jamais la clé secrète (sk_live) dans une app.',
            children: [Field(controller: _key, label: 'pk_live_…')],
          ),
          if (_status != null)
            Padding(padding: const EdgeInsets.only(bottom: 16), child: Text(_status!)),
          OutlinedButton.icon(
            onPressed: _testing ? null : _test,
            icon: const Icon(Icons.wifi_tethering),
            label: Text(_testing ? 'Test…' : 'Tester la connexion'),
          ),
          const SizedBox(height: 8),
          FilledButton.icon(onPressed: _save, icon: const Icon(Icons.save), label: const Text('Enregistrer')),
        ],
      ),
    );
  }
}
