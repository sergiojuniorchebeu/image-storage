import 'dart:convert';
import 'dart:typed_data';

import 'package:cloudbase_sdk/cloudbase_sdk.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../widgets/common.dart';
import '../widgets/data_sections.dart';

/// Articles: the text lives in Database (collection "articles"), the cover
/// image in Storage. Each document keeps a reference to its file:
///
///   { "title": "…", "content": "…",
///     "cover": { "file_id": 42, "url": "https://…", "name": "photo.png", … } }
const articlesCollection = 'articles';

Map<String, dynamic>? coverOf(CloudbaseDocument article) {
  final cover = article.data['cover'];
  return cover is Map ? Map<String, dynamic>.from(cover) : null;
}

class ArticlesScreen extends StatefulWidget {
  const ArticlesScreen({super.key});

  @override
  State<ArticlesScreen> createState() => _ArticlesScreenState();
}

class _ArticlesScreenState extends State<ArticlesScreen> {
  List<CloudbaseDocument>? _articles;

  @override
  void initState() {
    super.initState();
    // After the first frame: loading notifies AppState, which rebuilds.
    WidgetsBinding.instance.addPostFrameCallback((_) => _reload());
  }

  Future<void> _reload() async {
    final state = AppScope.of(context);
    await state.run('Articles', () async {
      final articles = await state.client.collection(articlesCollection).list(perPage: 50);
      if (mounted) setState(() => _articles = articles);
      return articles.map((a) => {'id': a.id, ...a.data}).toList();
    });
    if (mounted && _articles == null) setState(() => _articles = []);
  }

  Future<void> _open(Widget screen) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => screen));
    if (changed == true) await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final articles = _articles;
    final client = AppScope.of(context).client;
    // Interface only: the project's rules are what really refuse a write.
    final canWrite = client.hasRole('editor') || client.hasRole('admin');

    return Scaffold(
      appBar: AppBar(title: const Text('Articles')),
      floatingActionButton: canWrite
          ? FloatingActionButton.extended(
              onPressed: () => _open(const ArticleEditorScreen()),
              icon: const Icon(Icons.edit_outlined),
              label: const Text('Nouvel article'),
            )
          : null,
      body: articles == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _reload,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                children: [
                  const _HowItWorks(),
                  if (!canWrite) const _ReadOnly(),
                  if (articles.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 32),
                      child: Text('Aucun article. La collection « articles » sera créée à la première publication.', textAlign: TextAlign.center),
                    ),
                  for (final article in articles)
                    _ArticleCard(article: article, onTap: () => _open(ArticleDetailScreen(article: article))),
                ],
              ),
            ),
    );
  }
}

class _HowItWorks extends StatelessWidget {
  const _HowItWorks();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Card(
      color: theme.colorScheme.secondaryContainer,
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Text(
          'Publier un article = 2 appels : l’image part dans Storage, puis le document est créé dans Database avec cover.file_id et cover.url. Touchez un article pour voir le lien.',
          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSecondaryContainer),
        ),
      ),
    );
  }
}

/// Shown to users without the "editor" or "admin" role.
class _ReadOnly extends StatelessWidget {
  const _ReadOnly();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.lock_outline, size: 20),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'Lecture seule : publier demande le rôle « editor » ou « admin ». '
                'Donnez-le dans la console (Authentication → fiche utilisateur) ou avec un seed, '
                'et protégez l’écriture côté serveur avec la règle "\'editor\' in auth.roles".',
                style: theme.textTheme.bodySmall,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ArticleCard extends StatelessWidget {
  const _ArticleCard({required this.article, required this.onTap});

  final CloudbaseDocument article;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cover = coverOf(article);

    return Card(
      clipBehavior: Clip.antiAlias,
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (cover?['url'] != null)
              AspectRatio(
                aspectRatio: 16 / 9,
                child: Image.network(reachableUrl(context, cover!['url'] as String), fit: BoxFit.cover, errorBuilder: (_, _, _) => const _Missing()),
              ),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${article.data['title'] ?? 'Sans titre'}', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
                  if ('${article.data['content'] ?? ''}'.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text('${article.data['content']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodyMedium),
                  ],
                  const SizedBox(height: 10),
                  _LinkChip(documentId: article.id, fileId: cover?['file_id']),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "articles/abc → fichier #42", the reference in one line.
class _LinkChip extends StatelessWidget {
  const _LinkChip({required this.documentId, required this.fileId});

  final String documentId;
  final Object? fileId;

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.labelSmall?.copyWith(fontFamily: 'monospace');
    final shortId = documentId.length > 8 ? '${documentId.substring(0, 8)}…' : documentId;

    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 6,
      children: [
        const Icon(Icons.storage_outlined, size: 14),
        Text('$articlesCollection/$shortId', style: style),
        const Icon(Icons.arrow_forward, size: 14),
        const Icon(Icons.folder_outlined, size: 14),
        Text(fileId == null ? 'aucune image' : 'fichier #$fileId', style: style),
      ],
    );
  }
}

class _Missing extends StatelessWidget {
  const _Missing();

  @override
  Widget build(BuildContext context) => Container(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        child: const Center(child: Icon(Icons.broken_image_outlined)),
      );
}

// --- Create -----------------------------------------------------------------

class ArticleEditorScreen extends StatefulWidget {
  const ArticleEditorScreen({super.key});

  @override
  State<ArticleEditorScreen> createState() => _ArticleEditorScreenState();
}

class _ArticleEditorScreenState extends State<ArticleEditorScreen> {
  final _title = TextEditingController();
  final _content = TextEditingController();
  Uint8List? _image;
  String _imageName = 'cover.png';
  String? _step;

  @override
  void dispose() {
    _title.dispose();
    _content.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    try {
      final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1600, imageQuality: 85);
      if (file == null) return;
      final bytes = await file.readAsBytes();
      setState(() {
        _image = bytes;
        _imageName = file.name.isEmpty ? 'cover.jpg' : file.name;
      });
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Galerie indisponible : $e')));
    }
  }

  Future<void> _generate() async {
    final bytes = await generateImage();
    setState(() {
      _image = bytes;
      _imageName = 'cover-${DateTime.now().millisecondsSinceEpoch}.png';
    });
  }

  /// 1. image → Storage, 2. document → Database with the file's reference.
  /// If the document cannot be created, the uploaded file is deleted again.
  Future<void> _publish() async {
    final title = _title.text.trim();
    if (title.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Donnez un titre à l’article.')));
      return;
    }
    final state = AppScope.of(context);
    final navigator = Navigator.of(context);

    final ok = await runAndReport(context, 'Publication d’un article', () async {
      Map<String, dynamic>? file;
      if (_image != null) {
        setState(() => _step = '1/2 · Envoi de l’image dans Storage…');
        file = await state.client.storage.upload(bytes: _image!, filename: _imageName);
        state.log(true, 'Storage : fichier #${file['id']} créé', file);
      }

      setState(() => _step = '${file == null ? '1/1' : '2/2'} · Création du document dans Database…');
      try {
        final article = await state.client.collection(articlesCollection).add({
          'title': title,
          'content': _content.text.trim(),
          'cover': file == null
              ? null
              : {'file_id': file['id'], 'url': file['url'], 'name': file['original_name'], 'size': file['size'], 'type': file['mime_type']},
        });
        return {'document': '$articlesCollection/${article.id}', 'cover.file_id': file?['id'], ...article.data};
      } catch (_) {
        // Keep Storage clean: no article, no orphan file.
        if (file != null) await state.client.storage.delete(file['id'] as int).catchError((_) {});
        rethrow;
      }
    }, success: 'Article publié.');

    if (mounted) setState(() => _step = null);
    if (ok) navigator.pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final busy = _step != null;
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Nouvel article')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          GestureDetector(
            onTap: busy ? null : _pick,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: _image != null
                    ? Image.memory(_image!, fit: BoxFit.cover)
                    : Container(
                        color: scheme.surfaceContainerHighest,
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.add_photo_alternate_outlined, size: 36, color: scheme.onSurfaceVariant),
                            const SizedBox(height: 8),
                            const Text('Image de couverture (Storage)'),
                          ],
                        ),
                      ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              TextButton.icon(onPressed: busy ? null : _pick, icon: const Icon(Icons.photo_library_outlined), label: const Text('Galerie')),
              TextButton.icon(onPressed: busy ? null : _generate, icon: const Icon(Icons.auto_awesome_outlined), label: const Text('Générer')),
              const Spacer(),
              if (_image != null) TextButton(onPressed: busy ? null : () => setState(() => _image = null), child: const Text('Retirer')),
            ],
          ),
          const SizedBox(height: 8),
          Field(controller: _title, label: 'Titre'),
          const SizedBox(height: 12),
          TextField(
            controller: _content,
            minLines: 5,
            maxLines: 12,
            decoration: const InputDecoration(labelText: 'Contenu', alignLabelWithHint: true, border: OutlineInputBorder()),
          ),
          const SizedBox(height: 20),
          if (_step != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Row(children: [
                const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                const SizedBox(width: 12),
                Expanded(child: Text(_step!)),
              ]),
            ),
          FilledButton.icon(
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            onPressed: busy ? null : _publish,
            icon: const Icon(Icons.publish),
            label: const Text('Publier'),
          ),
        ],
      ),
    );
  }
}

// --- Detail: the link between the document and its file ----------------------

class ArticleDetailScreen extends StatefulWidget {
  const ArticleDetailScreen({super.key, required this.article});

  final CloudbaseDocument article;

  @override
  State<ArticleDetailScreen> createState() => _ArticleDetailScreenState();
}

class _ArticleDetailScreenState extends State<ArticleDetailScreen> {
  /// The file found in Storage for cover.file_id; null while checking.
  Map<String, dynamic>? _file;
  bool _checked = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _check());
  }

  /// Looks the referenced file up in Storage, to prove the link holds.
  Future<void> _check() async {
    final fileId = coverOf(widget.article)?['file_id'];
    if (fileId == null) {
      setState(() => _checked = true);
      return;
    }
    final state = AppScope.of(context);
    await state.run('Vérification du fichier #$fileId', () async {
      final files = await state.client.storage.list();
      final match = files.where((f) => f['id'] == fileId).firstOrNull;
      if (mounted) {
        setState(() {
          _file = match;
          _checked = true;
        });
      }
      return match ?? 'Fichier #$fileId introuvable dans Storage';
    });
    if (mounted && !_checked) setState(() => _checked = true);
  }

  /// Deletes the document, then its file: nothing is left behind.
  Future<void> _delete() async {
    final state = AppScope.of(context);
    final navigator = Navigator.of(context);
    final fileId = coverOf(widget.article)?['file_id'];

    final ok = await runAndReport(context, 'Suppression de l’article', () async {
      await state.client.collection(articlesCollection).delete(widget.article.id);
      if (fileId is int) await state.client.storage.delete(fileId);
      return {'document supprimé': '$articlesCollection/${widget.article.id}', 'fichier supprimé': fileId};
    }, success: 'Article et image supprimés.');
    if (ok) navigator.pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final article = widget.article;
    final cover = coverOf(article);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Article'),
        actions: [IconButton(onPressed: _delete, icon: const Icon(Icons.delete_outline), tooltip: 'Supprimer')],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (cover?['url'] != null)
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: Image.network(reachableUrl(context, cover!['url'] as String), fit: BoxFit.cover, errorBuilder: (_, _, _) => const _Missing()),
              ),
            ),
          const SizedBox(height: 16),
          Text('${article.data['title'] ?? 'Sans titre'}', style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Text('${article.data['content'] ?? ''}', style: theme.textTheme.bodyLarge),
          const SizedBox(height: 24),
          Text('Lien Database ↔ Storage', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
          const SizedBox(height: 12),
          _Box(
            icon: Icons.storage_outlined,
            title: 'Database · document',
            rows: {
              'collection': articlesCollection,
              'id': article.id,
              'owner': article.owner ?? '—',
              'cover.file_id': '${cover?['file_id'] ?? 'null'}',
            },
            highlight: 'cover.file_id',
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.south, color: theme.colorScheme.primary),
                const SizedBox(width: 6),
                Text('cover.file_id = id du fichier', style: theme.textTheme.labelSmall),
              ],
            ),
          ),
          if (cover == null)
            const _Box(icon: Icons.folder_outlined, title: 'Storage', rows: {'fichier': 'aucun (article sans image)'})
          else
            _Box(
              icon: Icons.folder_outlined,
              title: 'Storage · fichier',
              rows: {
                'id': '${_file?['id'] ?? cover['file_id']}',
                'nom': '${_file?['original_name'] ?? cover['name'] ?? '—'}',
                'taille': '${_file?['size'] ?? cover['size'] ?? '—'} octets',
                'type': '${_file?['mime_type'] ?? cover['type'] ?? '—'}',
                'url': '${_file?['url'] ?? cover['url']}',
              },
              highlight: 'id',
              status: !_checked
                  ? (Icons.hourglass_empty, 'Vérification dans Storage…', theme.colorScheme.onSurfaceVariant)
                  : _file != null
                      ? (Icons.check_circle, 'Fichier présent dans Storage : le lien est valide', Colors.green.shade700)
                      : (Icons.warning_amber, 'Fichier introuvable : la référence est orpheline', theme.colorScheme.error),
            ),
          const SizedBox(height: 20),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: const Text('Document JSON brut'),
            children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: theme.colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(12)),
                child: SelectableText(
                  const JsonEncoder.withIndent('  ').convert({'id': article.id, 'owner': article.owner, 'data': article.data}),
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Box extends StatelessWidget {
  const _Box({required this.icon, required this.title, required this.rows, this.highlight, this.status});

  final IconData icon;
  final String title;
  final Map<String, String> rows;
  final String? highlight;
  final (IconData, String, Color)? status;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final mono = theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace');

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [Icon(icon, size: 18), const SizedBox(width: 8), Text(title, style: theme.textTheme.titleSmall)]),
            const SizedBox(height: 10),
            for (final entry in rows.entries)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(width: 104, child: Text(entry.key, style: mono?.copyWith(color: theme.colorScheme.onSurfaceVariant))),
                    Expanded(
                      child: SelectableText(
                        entry.value,
                        style: entry.key == highlight ? mono?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.w700) : mono,
                      ),
                    ),
                  ],
                ),
              ),
            if (status != null) ...[
              const SizedBox(height: 10),
              Row(children: [
                Icon(status!.$1, size: 16, color: status!.$3),
                const SizedBox(width: 6),
                Expanded(child: Text(status!.$2, style: theme.textTheme.bodySmall?.copyWith(color: status!.$3))),
              ]),
            ],
          ],
        ),
      ),
    );
  }
}
