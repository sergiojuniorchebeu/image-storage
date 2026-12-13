import 'package:flutter/material.dart';

import '../app_state.dart';
import '../screens/settings_screen.dart';
import 'common.dart';

/// App-bar buttons for the developer: API log and server settings.
class DevTools extends StatelessWidget {
  const DevTools({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: 'Journal des appels API',
          onPressed: () => showModalBottomSheet<void>(
            context: context,
            isScrollControlled: true,
            showDragHandle: true,
            builder: (_) => const FractionallySizedBox(heightFactor: 0.8, child: LogView()),
          ),
          icon: Badge(isLabelVisible: state.logs.isNotEmpty, label: Text('${state.logs.length}'), child: const Icon(Icons.receipt_long_outlined)),
        ),
        IconButton(
          tooltip: 'Réglages développeur',
          onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SettingsScreen())),
          icon: const Icon(Icons.tune),
        ),
      ],
    );
  }
}

/// Every Cloudbase call made by the app, with its response.
class LogView extends StatelessWidget {
  const LogView({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final scheme = Theme.of(context).colorScheme;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 8, 8),
          child: Row(
            children: [
              Text('Journal des appels API', style: Theme.of(context).textTheme.titleMedium),
              const Spacer(),
              TextButton(onPressed: state.logs.isEmpty ? null : state.clearLogs, child: const Text('Effacer')),
            ],
          ),
        ),
        Expanded(
          child: state.logs.isEmpty
              ? const Center(child: Text('Les appels à Cloudbase s’afficheront ici.'))
              : ListView.separated(
                  itemCount: state.logs.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final LogEntry entry = state.logs[index];
                    final time = [entry.at.hour, entry.at.minute, entry.at.second].map((v) => v.toString().padLeft(2, '0')).join(':');

                    return ExpansionTile(
                      leading: Icon(entry.ok ? Icons.check_circle : Icons.error, color: entry.ok ? Colors.green : scheme.error),
                      title: Text(entry.title),
                      subtitle: Text(time),
                      children: [
                        if (entry.detail != null)
                          Container(
                            width: double.infinity,
                            margin: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(color: scheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(8)),
                            child: SelectableText(entry.detail!, style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                          ),
                      ],
                    );
                  },
                ),
        ),
      ],
    );
  }
}
