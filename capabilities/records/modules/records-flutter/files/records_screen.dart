// Example created by the CloudsKit toolkit (records-flutter {{module.version}}). App-owned and
// unbranded: restyle it with your design system or replace it. It is never upgraded.
//
// Add it to the app shell in lib/main.dart, for example:
//   ShellDestination(
//     label: '…', icon: Icons.list_alt_outlined, selectedIcon: Icons.list_alt,
//     builder: (_) => RecordsScreen(repository: RecordsRepository(transport, token: () async => auth.token)),
//   ),
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '{{derived.flutterImport}}/cloudskit/records/records_controller.dart';
import '{{derived.flutterImport}}/cloudskit/records/records_fields.dart';
import '{{derived.flutterImport}}/cloudskit/records/records_models.dart';
import '{{derived.flutterImport}}/cloudskit/records/records_repository.dart';

/// The signed-in user's {{options.name}}: a list, a form generated from the fields, tap to edit and
/// swipe to delete. Uses only the app's [Theme].
class RecordsScreen extends StatefulWidget {
  const RecordsScreen({super.key, required this.repository});

  final RecordsRepository repository;

  @override
  State<RecordsScreen> createState() => _RecordsScreenState();
}

class _RecordsScreenState extends State<RecordsScreen> {
  late final RecordsController _controller = RecordsController(widget.repository);

  List<FieldSpec> get _fields => widget.repository.spec;

  /// The first string field titles each row; the first boolean field is its checkbox.
  FieldSpec? get _titleField => _fields.where((f) => f.type == FieldType.string).firstOrNull;
  FieldSpec? get _checkField => _fields.where((f) => f.type == FieldType.boolean).firstOrNull;

  @override
  void initState() {
    super.initState();
    _controller.load();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _showError(Object error) {
    if (!mounted) return;
    final message = error is RecordsException ? error.message : 'Something went wrong. Try again.';
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _openForm([RecordItem? item]) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (_) => _RecordForm(
        fields: _fields,
        initial: item,
        onSubmit: (values) => item == null ? _controller.create(values) : _controller.update(item.id, values),
      ),
    );
  }

  Future<void> _remove(RecordItem item) async {
    try {
      await _controller.remove(item.id);
    } catch (error) {
      _showError(error);
    }
  }

  Future<void> _toggle(RecordItem item, FieldSpec field, bool value) async {
    try {
      await _controller.update(item.id, {field.name: value});
    } catch (error) {
      _showError(error);
    }
  }

  String _format(BuildContext context, FieldSpec field, Object? value) {
    if (value == null) return '—';
    return switch (value) {
      DateTime date => MaterialLocalizations.of(context).formatMediumDate(date),
      bool flag => flag ? 'Yes' : 'No',
      _ => '$value',
    };
  }

  @override
  Widget build(BuildContext context) {
    final title = fieldLabel(resourceName);
    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [
          IconButton(tooltip: 'Refresh', icon: const Icon(Icons.refresh), onPressed: _controller.load),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openForm,
        icon: const Icon(Icons.add),
        label: Text('New ${singular(resourceName)}'),
      ),
      body: SafeArea(
        child: ListenableBuilder(
          listenable: _controller,
          builder: (context, _) {
            final items = _controller.items;
            if (items.isEmpty && _controller.loading) return const Center(child: CircularProgressIndicator());
            if (items.isEmpty && _controller.error != null) {
              return _Message(
                icon: Icons.cloud_off_outlined,
                text: _controller.error is RecordsException
                    ? (_controller.error! as RecordsException).message
                    : 'Could not load $resourceName.',
                action: FilledButton.tonal(onPressed: _controller.load, child: const Text('Try again')),
              );
            }
            if (items.isEmpty) {
              return _Message(icon: Icons.inbox_outlined, text: 'No $resourceName yet.');
            }
            return RefreshIndicator(
              onRefresh: _controller.load,
              child: ListView.separated(
                padding: const EdgeInsets.only(bottom: 96),
                itemCount: items.length,
                separatorBuilder: (context, index) => const Divider(height: 1),
                itemBuilder: (context, index) => _tile(context, items[index]),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _tile(BuildContext context, RecordItem item) {
    final theme = Theme.of(context);
    final titleField = _titleField;
    final checkField = _checkField;
    final details = [
      for (final field in _fields)
        if (field != titleField && field != checkField) '${field.label}: ${_format(context, field, item[field.name])}',
    ];
    final pending = item.id.startsWith('pending-');
    final checked = checkField == null ? null : item[checkField.name] == true;
    return Dismissible(
      key: ValueKey(item.id),
      direction: pending ? DismissDirection.none : DismissDirection.endToStart,
      background: Container(
        color: theme.colorScheme.errorContainer,
        alignment: AlignmentDirectional.centerEnd,
        padding: const EdgeInsets.symmetric(horizontal: 24),
        child: Icon(Icons.delete_outline, color: theme.colorScheme.onErrorContainer),
      ),
      onDismissed: (_) => _remove(item),
      child: ListTile(
        enabled: !pending,
        leading: checkField == null
            ? null
            : Checkbox(
                value: checked,
                onChanged: pending ? null : (value) => _toggle(item, checkField, value ?? false),
              ),
        title: Text(
          titleField == null ? singular(resourceName) : _format(context, titleField, item[titleField.name]),
          style: checked == true
              ? TextStyle(decoration: TextDecoration.lineThrough, color: theme.colorScheme.onSurfaceVariant)
              : null,
        ),
        subtitle: details.isEmpty ? null : Text(details.join(' · ')),
        onTap: pending ? null : () => _openForm(item),
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.text, this.action});

  final IconData icon;
  final String text;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 40, color: theme.colorScheme.onSurfaceVariant),
            const SizedBox(height: 12),
            Text(text, style: theme.textTheme.bodyLarge, textAlign: TextAlign.center),
            if (action != null) ...[const SizedBox(height: 16), action!],
          ],
        ),
      ),
    );
  }
}

/// A create or edit form generated from the fields: text, number, switch and date picker.
class _RecordForm extends StatefulWidget {
  const _RecordForm({required this.fields, required this.onSubmit, this.initial});

  final List<FieldSpec> fields;
  final RecordItem? initial;
  final Future<RecordItem> Function(Map<String, Object?> values) onSubmit;

  @override
  State<_RecordForm> createState() => _RecordFormState();
}

class _RecordFormState extends State<_RecordForm> {
  final Map<String, TextEditingController> _text = {};
  final Map<String, bool> _flags = {};
  final Map<String, DateTime?> _dates = {};
  Map<String, List<String>> _errors = const {};
  String? _message;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    for (final field in widget.fields) {
      final value = initial?[field.name];
      switch (field.type) {
        case FieldType.string:
        case FieldType.number:
          _text[field.name] = TextEditingController(text: value == null ? '' : '$value');
        case FieldType.boolean:
          _flags[field.name] = value == true;
        case FieldType.date:
          _dates[field.name] = value is DateTime ? value : (initial == null && !field.optional ? _today() : null);
      }
    }
  }

  @override
  void dispose() {
    for (final controller in _text.values) {
      controller.dispose();
    }
    super.dispose();
  }

  static DateTime _today() {
    final now = DateTime.now();
    return DateTime.utc(now.year, now.month, now.day);
  }

  /// The form as wire values, so it is validated exactly as the API validates it.
  Map<String, Object?> _wireValues() => {
        for (final field in widget.fields)
          field.name: switch (field.type) {
            FieldType.string => _text[field.name]!.text,
            FieldType.number => _number(_text[field.name]!.text),
            FieldType.boolean => _flags[field.name],
            FieldType.date => _dates[field.name] == null ? null : formatIsoDate(_dates[field.name]!),
          },
      };

  static Object? _number(String text) {
    final trimmed = text.trim();
    if (trimmed.isEmpty) return null;
    return num.tryParse(trimmed) ?? trimmed;
  }

  Future<void> _save() async {
    final result = validateRecord(widget.fields, _wireValues(), create: widget.initial == null);
    if (!result.ok) {
      setState(() {
        _errors = result.fieldErrors;
        _message = result.message;
      });
      return;
    }
    setState(() {
      _saving = true;
      _errors = const {};
      _message = null;
    });
    final navigator = Navigator.of(context);
    try {
      await widget.onSubmit(decodeValues(result.values!, widget.fields));
      if (mounted) navigator.pop();
    } on RecordsException catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _errors = error.fieldErrors;
        _message = error.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _message = 'Something went wrong. Try again.';
      });
    }
  }

  Future<void> _pickDate(FieldSpec field) async {
    final current = _dates[field.name];
    final picked = await showDatePicker(
      context: context,
      initialDate: current ?? _today(),
      firstDate: DateTime(1900),
      lastDate: DateTime(2100, 12, 31),
    );
    if (picked != null && mounted) {
      setState(() => _dates[field.name] = DateTime.utc(picked.year, picked.month, picked.day));
    }
  }

  String? _errorFor(FieldSpec field) {
    final messages = _errors[field.name];
    return messages == null || messages.isEmpty ? null : messages.first;
  }

  Widget _input(BuildContext context, FieldSpec field) {
    final theme = Theme.of(context);
    final label = field.optional ? '${field.label} (optional)' : field.label;
    final error = _errorFor(field);
    switch (field.type) {
      case FieldType.string:
      case FieldType.number:
        final number = field.type == FieldType.number;
        return TextField(
          controller: _text[field.name],
          enabled: !_saving,
          keyboardType: number ? const TextInputType.numberWithOptions(decimal: true, signed: true) : TextInputType.text,
          inputFormatters: number ? [FilteringTextInputFormatter.allow(RegExp(r'[-0-9.eE+]'))] : null,
          textCapitalization: number ? TextCapitalization.none : TextCapitalization.sentences,
          decoration: InputDecoration(labelText: label, errorText: error, border: const OutlineInputBorder()),
        );
      case FieldType.boolean:
        return SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(label),
          subtitle: error == null ? null : Text(error, style: TextStyle(color: theme.colorScheme.error)),
          value: _flags[field.name] ?? false,
          onChanged: _saving ? null : (value) => setState(() => _flags[field.name] = value),
        );
      case FieldType.date:
        final value = _dates[field.name];
        return InputDecorator(
          decoration: InputDecoration(
            labelText: label,
            errorText: error,
            border: const OutlineInputBorder(),
            suffixIcon: value != null && field.optional && !_saving
                ? IconButton(
                    tooltip: 'Clear',
                    icon: const Icon(Icons.clear),
                    onPressed: () => setState(() => _dates[field.name] = null),
                  )
                : null,
          ),
          child: InkWell(
            onTap: _saving ? null : () => _pickDate(field),
            child: Row(
              children: [
                Icon(Icons.calendar_today_outlined, size: 18, color: theme.colorScheme.onSurfaceVariant),
                const SizedBox(width: 12),
                Text(value == null ? 'Pick a date' : MaterialLocalizations.of(context).formatMediumDate(value)),
              ],
            ),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final editing = widget.initial != null;
    final noun = singular(resourceName);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(editing ? 'Edit $noun' : 'New $noun', style: theme.textTheme.titleLarge),
            const SizedBox(height: 16),
            for (final field in widget.fields) ...[
              _input(context, field),
              const SizedBox(height: 12),
            ],
            if (_message != null) ...[
              Text(_message!, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.error)),
              const SizedBox(height: 12),
            ],
            FilledButton(
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Saving…' : (editing ? 'Save' : 'Add $noun')),
            ),
          ],
        ),
      ),
    );
  }
}
