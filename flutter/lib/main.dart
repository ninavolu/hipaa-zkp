import 'package:flutter/material.dart';
import 'eligibility_button.dart';
import 'eligibility_service.dart';

void main() {
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'HIPAA-ZKP Intake Demo',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.indigo),
        useMaterial3: true,
      ),
      home: const IntakePage(),
    );
  }
}

class IntakePage extends StatefulWidget {
  const IntakePage({super.key});

  @override
  State<IntakePage> createState() => _IntakePageState();
}

class _IntakePageState extends State<IntakePage> {
  final _ageController = TextEditingController(text: '34');
  final _codesController = TextEditingController(text: 'E11.9, I10');
  bool _consent = true;

  bool _saving = false;
  String? _patientId;
  String? _commitment;
  String? _error;

  Future<void> _submit() async {
    setState(() {
      _saving = true;
      _error = null;
      _patientId = null;
      _commitment = null;
    });

    try {
      final age = int.parse(_ageController.text.trim());
      final codes = _codesController.text
          .split(',')
          .map((c) => c.trim())
          .where((c) => c.isNotEmpty)
          .toList();

      final patientId = await EligibilityService.storePatient(
        age: age,
        diagnosisCodes: codes,
        consent: _consent,
      );

      setState(() {
        _patientId = patientId;
      });
    } catch (e) {
      setState(() => _error = 'Error: $e');
    } finally {
      setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('HIPAA-ZKP Intake Demo')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 480),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Step 1: Store patient record (encrypted on prover)',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _ageController,
                  decoration: const InputDecoration(
                    labelText: 'Age',
                    border: OutlineInputBorder(),
                  ),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _codesController,
                  decoration: const InputDecoration(
                    labelText: 'Diagnosis codes (comma-separated)',
                    border: OutlineInputBorder(),
                    helperText: 'e.g. E11.9, I10',
                  ),
                ),
                const SizedBox(height: 12),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: const Text('Patient consents to trial matching'),
                  value: _consent,
                  onChanged: (v) => setState(() => _consent = v ?? false),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _saving ? null : _submit,
                  child: _saving
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                              strokeWidth: 2, color: Colors.white),
                        )
                      : const Text('Save Patient Record'),
                ),

                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: Colors.red)),
                ],

                if (_patientId != null) ...[
                  const Divider(height: 40),
                  Text(
                    'Patient stored. Server returned only:',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 4),
                  SelectableText('patient_id: $_patientId'),
                  if (_commitment != null) SelectableText('commitment: $_commitment'),
                  const SizedBox(height: 24),
                  Text(
                    'Step 2: Check eligibility (no PHI sent)',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 16),
                  EligibilityButton(
                    patientId: _patientId!,
                    targetCode: 'E11.9',
                    trialId: 'NCT04567890',
                    trialName: 'Type 2 Diabetes Management Study',
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
