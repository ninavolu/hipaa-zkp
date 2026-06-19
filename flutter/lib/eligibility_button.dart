// eligibility_button.dart
// Drop-in widget that triggers the full ZKP proof-verify flow
// and shows the result inline.
//
// Usage:
//   EligibilityButton(
//     patientId: _patientId,    // from storePatient()
//     targetCode: 'E11.9',
//     trialId: 'NCT04567890',
//     trialName: 'Type 2 Diabetes Management Study',
//   )

import 'package:flutter/material.dart';
import 'eligibility_service.dart';

class EligibilityButton extends StatefulWidget {
  final String patientId;
  final String targetCode;
  final String trialId;
  final String trialName;

  const EligibilityButton({
    super.key,
    required this.patientId,
    required this.targetCode,
    required this.trialId,
    required this.trialName,
  });

  @override
  State<EligibilityButton> createState() => _EligibilityButtonState();
}

class _EligibilityButtonState extends State<EligibilityButton> {
  bool _loading = false;
  EligibilityResult? _result;
  String? _error;

  Future<void> _check() async {
    setState(() {
      _loading = true;
      _result = null;
      _error = null;
    });

    try {
      final result = await EligibilityService.checkEligibility(
        patientId: widget.patientId,
        targetCode: widget.targetCode,
        trialId: widget.trialId,
      );
      if (mounted) setState(() => _result = result);
    } on EligibilityException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (e) {
      if (mounted) setState(() => _error = 'Network error. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Trial info
        Text(
          widget.trialName,
          style: Theme.of(context).textTheme.titleSmall,
        ),
        const SizedBox(height: 8),

        // Button
        FilledButton.icon(
          onPressed: _loading ? null : _check,
          icon: _loading
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              : const Icon(Icons.verified_user_outlined),
          label: Text(_loading ? 'Generating proof...' : 'Check Eligibility'),
        ),

        // Result badge
        if (_result != null) ...[
          const SizedBox(height: 12),
          _ResultBadge(eligible: _result!.eligible),
          const SizedBox(height: 4),
          Text(
            'Verified at ${_result!.verifiedAt.toLocal().toString().substring(0, 16)}',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Colors.grey),
            textAlign: TextAlign.center,
          ),
        ],

        // Error
        if (_error != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.red.shade50,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: Colors.red.shade200),
            ),
            child: Text(
              _error!,
              style: TextStyle(color: Colors.red.shade800),
              textAlign: TextAlign.center,
            ),
          ),
        ],
      ],
    );
  }
}

class _ResultBadge extends StatelessWidget {
  final bool eligible;
  const _ResultBadge({required this.eligible});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      decoration: BoxDecoration(
        color: eligible ? Colors.green.shade50 : Colors.red.shade50,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: eligible ? Colors.green.shade300 : Colors.red.shade300,
        ),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            eligible ? Icons.check_circle : Icons.cancel,
            color: eligible ? Colors.green.shade700 : Colors.red.shade700,
            size: 20,
          ),
          const SizedBox(width: 8),
          Text(
            eligible ? 'Eligible for trial' : 'Not eligible for trial',
            style: TextStyle(
              color: eligible ? Colors.green.shade800 : Colors.red.shade800,
              fontWeight: FontWeight.w600,
              fontSize: 15,
            ),
          ),
        ],
      ),
    );
  }
}
