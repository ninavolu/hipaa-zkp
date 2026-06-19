// eligibility_service.dart
// Handles all ZKP eligibility check API calls from the Flutter intake form.
// The app never stores PHI locally — patient_id is held in memory only.

import 'dart:convert';
import 'package:http/http.dart' as http;

class EligibilityService {
  // Hospital prover — stays behind hospital firewall.
  // In production, replace with your actual internal URL or reverse proxy.
  static const String _proverBase = 'http://localhost:3001';

  // Trial sponsor verifier — external, public endpoint.
  static const String _verifierBase = 'http://localhost:3002';

  static const Duration _timeout = Duration(seconds: 30); // proof gen takes ~2-5s

  // ── Step 1: Store patient record ─────────────────────────────────────────
  // Called when the intake form is submitted.
  // Returns patient_id (UUID) to be held in memory for this session only.
  static Future<String> storePatient({
    required int age,
    required List<String> diagnosisCodes,
    required bool consent,
  }) async {
    final uri = Uri.parse('$_proverBase/patient');
    final body = jsonEncode({
      'age': age,
      'diagnosis_codes': diagnosisCodes,
      'consent': consent,
    });

    final response = await http
        .post(uri, headers: _jsonHeaders(), body: body)
        .timeout(_timeout);

    if (response.statusCode != 201) {
      final err = jsonDecode(response.body);
      throw EligibilityException('Failed to store patient: ${err['error']}');
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return data['patient_id'] as String;
  }

  // ── Step 2+3: Generate proof then verify ─────────────────────────────────
  // Called when user taps "Check Eligibility" for a specific trial.
  // Returns true if eligible, false if not. Throws on network/server error.
  static Future<EligibilityResult> checkEligibility({
    required String patientId,
    required String targetCode,    // ICD-10 string e.g. "E11.9"
    required String trialId,       // e.g. "NCT04567890"
  }) async {
    // 2a. Ask prover to generate proof (internal hospital call)
    final proofUri = Uri.parse('$_proverBase/eligibility/proof');
    final proofBody = jsonEncode({
      'patient_id': patientId,
      'target_code': targetCode,
      'trial_id': trialId,
    });

    final proofResponse = await http
        .post(proofUri, headers: _jsonHeaders(), body: proofBody)
        .timeout(_timeout);

    if (proofResponse.statusCode != 200) {
      throw EligibilityException('Prover error: ${proofResponse.body}');
    }

    final proofData = jsonDecode(proofResponse.body) as Map<String, dynamic>;

    // If the prover determined the patient is ineligible (failed constraints),
    // it returns eligible: false with null proof — skip the verify call.
    if (proofData['proof'] == null) {
      return EligibilityResult(
        eligible: false,
        trialId: trialId,
        verifiedAt: DateTime.now(),
      );
    }

    // 2b. Send proof to sponsor verifier
    final verifyUri = Uri.parse('$_verifierBase/eligibility/verify');
    final verifyBody = jsonEncode({
      'proof': proofData['proof'],
      'public_signals': proofData['public_signals'],
      'trial_id': trialId,
    });

    final verifyResponse = await http
        .post(verifyUri, headers: _jsonHeaders(), body: verifyBody)
        .timeout(_timeout);

    if (verifyResponse.statusCode != 200) {
      throw EligibilityException('Verifier error: ${verifyResponse.body}');
    }

    final verifyData = jsonDecode(verifyResponse.body) as Map<String, dynamic>;
    return EligibilityResult(
      eligible: verifyData['eligible'] as bool,
      trialId: verifyData['trial_id'] as String,
      verifiedAt: DateTime.parse(verifyData['verified_at'] as String),
    );
  }

  static Map<String, String> _jsonHeaders() => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
}

// ── Result model ──────────────────────────────────────────────────────────────

class EligibilityResult {
  final bool eligible;
  final String trialId;
  final DateTime verifiedAt;

  const EligibilityResult({
    required this.eligible,
    required this.trialId,
    required this.verifiedAt,
  });
}

class EligibilityException implements Exception {
  final String message;
  const EligibilityException(this.message);

  @override
  String toString() => 'EligibilityException: $message';
}
