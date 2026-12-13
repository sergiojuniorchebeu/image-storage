import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:flutter/material.dart';

import 'common.dart';

/// A small PNG drawn by the app, so Storage can be tried without a gallery plugin.
Future<Uint8List> generateImage() async {
  final random = Random();
  final color = HSVColor.fromAHSV(1, random.nextDouble() * 360, 0.55, 0.95).toColor();
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.drawRect(const Rect.fromLTWH(0, 0, 256, 256), Paint()..color = color);
  canvas.drawCircle(const Offset(128, 128), 72, Paint()..color = Colors.white.withValues(alpha: 0.85));
  final text = TextPainter(
    text: TextSpan(text: TimeOfDay.now().format24h(), style: const TextStyle(color: Colors.black87, fontSize: 34, fontWeight: FontWeight.w700)),
    textDirection: TextDirection.ltr,
  )..layout();
  text.paint(canvas, Offset(128 - text.width / 2, 128 - text.height / 2));
  final image = await recorder.endRecording().toImage(256, 256);
  final bytes = await image.toByteData(format: ui.ImageByteFormat.png);

  return bytes!.buffer.asUint8List();
}

/// File URLs use the server's APP_URL (often localhost): point them at the
/// address this device actually uses, e.g. 10.0.2.2 on the Android emulator.
String reachableUrl(BuildContext context, String url) {
  final file = Uri.parse(url);
  final base = Uri.parse(AppScope.of(context).baseUrl);

  return ['localhost', '127.0.0.1'].contains(file.host) ? file.replace(scheme: base.scheme, host: base.host, port: base.port).toString() : url;
}

extension on TimeOfDay {
  String format24h() => '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';
}

/// Notes stored in the project's "notes" collection (created on first add).
class NotesSection extends StatefulWidget {
  const NotesSection({super.key});

  @override
  State<NotesSection> createState() => NotesSectionState();
}

class NotesSectionState extends State<NotesSection> {
  final _text = TextEditingController();
  List<CloudbaseDocument> _notes = [];

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> reload() async {
    final state = AppScope.of(context);
    await state.run('Notes', () async {
      final notes = await state.client.collection('notes').list();
      if (mounted) setState(() => _notes = notes);
      return notes.map((n) => {'id': n.id, ...n.data}).toList();
    });
  }

  Future<void> _add() async {
    final text = _text.text.trim();
    if (text.isEmpty) return;
    final state = AppScope.of(context);
    final ok = await runAndReport(context, 'Ajout d’une note', () => state.client.collection('notes').add({'text': text, 'done': false}).then((d) => {'id': d.id, ...d.data}));
    if (ok) {
      _text.clear();
      await reload();
    }
  }

  Future<void> _toggle(CloudbaseDocument note) async {
    final state = AppScope.of(context);
    final ok = await runAndReport(context, 'Mise à jour', () => state.client.collection('notes').update(note.id, {'done': note.data['done'] != true}).then((d) => d.data));
    if (ok) await reload();
  }

  Future<void> _delete(CloudbaseDocument note) async {
    final state = AppScope.of(context);
    final ok = await runAndReport(context, 'Suppression de la note', () => state.client.collection('notes').delete(note.id));
    if (ok) await reload();
  }

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;

    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.storage_outlined, size: 20),
                const SizedBox(width: 12),
                Expanded(child: Text('Notes · Database', style: Theme.of(context).textTheme.titleSmall)),
                Text('${_notes.length}', style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(width: 8),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _text,
                    onSubmitted: (_) => _add(),
                    decoration: const InputDecoration(hintText: 'Nouvelle note…', isDense: true, border: OutlineInputBorder()),
                  ),
                ),
                IconButton(onPressed: busy ? null : _add, icon: const Icon(Icons.add_circle)),
              ],
            ),
            if (_notes.isEmpty)
              const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('Aucune note. La collection « notes » sera créée au premier ajout.'))
            else
              for (final note in _notes)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: note.data['done'] == true,
                  onChanged: busy ? null : (_) => _toggle(note),
                  title: Text(
                    '${note.data['text'] ?? note.data}',
                    style: note.data['done'] == true ? const TextStyle(decoration: TextDecoration.lineThrough) : null,
                  ),
                  secondary: IconButton(icon: const Icon(Icons.delete_outline), onPressed: busy ? null : () => _delete(note)),
                ),
          ],
        ),
      ),
    );
  }
}

/// Files uploaded to the project's Storage.
class FilesSection extends StatefulWidget {
  const FilesSection({super.key});

  @override
  State<FilesSection> createState() => FilesSectionState();
}

class FilesSectionState extends State<FilesSection> {
  List<Map<String, dynamic>> _files = [];

  Future<void> reload() async {
    final state = AppScope.of(context);
    await state.run('Fichiers', () async {
      final files = await state.client.storage.list();
      if (mounted) setState(() => _files = files);
      return files;
    });
  }

  Future<void> _upload() async {
    final state = AppScope.of(context);
    final ok = await runAndReport(context, 'Envoi d’une image', () async {
      final bytes = await generateImage();
      return state.client.storage.upload(bytes: bytes, filename: 'image-${DateTime.now().millisecondsSinceEpoch}.png');
    }, success: 'Image envoyée.');
    if (ok) await reload();
  }

  Future<void> _delete(Map<String, dynamic> file) async {
    final state = AppScope.of(context);
    final ok = await runAndReport(context, 'Suppression du fichier', () => state.client.storage.delete(file['id'] as int));
    if (ok) await reload();
  }

  @override
  Widget build(BuildContext context) {
    final busy = AppScope.of(context).busy;

    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.folder_outlined, size: 20),
                const SizedBox(width: 12),
                Expanded(child: Text('Fichiers · Storage', style: Theme.of(context).textTheme.titleSmall)),
                TextButton.icon(onPressed: busy ? null : _upload, icon: const Icon(Icons.upload), label: const Text('Envoyer une image')),
              ],
            ),
            const SizedBox(height: 8),
            if (_files.isEmpty)
              const Text('Aucun fichier. Le bouton envoie une image générée par l’app.')
            else
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  for (final file in _files)
                    Stack(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: file['type'] == 'image'
                              ? Image.network(reachableUrl(context, file['url'] as String), width: 88, height: 88, fit: BoxFit.cover, errorBuilder: (_, _, _) => const _Placeholder(icon: Icons.broken_image_outlined))
                              : const _Placeholder(icon: Icons.picture_as_pdf_outlined),
                        ),
                        Positioned(
                          right: 2,
                          top: 2,
                          child: IconButton.filledTonal(
                            visualDensity: VisualDensity.compact,
                            iconSize: 16,
                            onPressed: busy ? null : () => _delete(file),
                            icon: const Icon(Icons.close),
                          ),
                        ),
                      ],
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}

class _Placeholder extends StatelessWidget {
  const _Placeholder({required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) => Container(
        width: 88,
        height: 88,
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        child: Icon(icon),
      );
}
