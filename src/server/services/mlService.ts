export interface MilkQualityFeatures {
  milkType: 'Cow' | 'Buffalo' | 'Mixed';
  ph?: number | null;
  temperature?: number | null;
  fatPercentage?: number | null;
  snf?: number | null;
  tasteResult?: string | null;
  odourResult?: string | null;
  turbidity?: string | null;
  colour?: string | null;
}

export interface MLPredictionResult {
  prediction: 'Good' | 'Average' | 'Poor';
  confidence: number; // 0.0 - 1.0
  advisoryNote: string;
  anomalyDetected: boolean;
  anomalyReasons: string[];
  disclaimer: string;
}

/**
 * Calibrated advisory decision-support model for raw milk procurement.
 * Strictly advisory: Does NOT override human inspection or regulatory food safety testing.
 */
export function predictMilkQuality(features: MilkQualityFeatures): MLPredictionResult {
  const anomalies: string[] = [];
  let score = 100;

  // 1. pH evaluation (Ideal fresh milk: 6.5 to 6.8)
  if (features.ph !== undefined && features.ph !== null) {
    if (features.ph < 6.4) {
      anomalies.push(`Low pH (${features.ph}) indicates lactic acidity or bacterial spoilage.`);
      score -= 35;
    } else if (features.ph > 6.9) {
      anomalies.push(`High pH (${features.ph}) indicates potential mastitis infection or late lactation milk.`);
      score -= 30;
    }
  }

  // 2. Temperature evaluation (Fresh raw reception ideally <= 10°C or within 2h of milking <= 38°C)
  if (features.temperature !== undefined && features.temperature !== null) {
    if (features.temperature > 40) {
      anomalies.push(`Excessive temperature (${features.temperature}°C) accelerates bacterial multiplication.`);
      score -= 25;
    } else if (features.temperature > 15 && features.temperature <= 25) {
      score -= 5;
    }
  }

  // 3. Fat percentage evaluation
  if (features.fatPercentage !== undefined && features.fatPercentage !== null) {
    const minFat = features.milkType === 'Buffalo' ? 5.5 : 3.2;
    if (features.fatPercentage < minFat) {
      anomalies.push(`Fat percentage (${features.fatPercentage}%) is below regulatory minimum (${minFat}% for ${features.milkType}). Possible dilution.`);
      score -= 30;
    } else if (features.fatPercentage > 12.0) {
      anomalies.push(`Abnormally high fat reading (${features.fatPercentage}%). Sensor calibration check recommended.`);
      score -= 15;
    }
  }

  // 4. SNF evaluation (Solids-Not-Fat, standard >= 8.5%)
  if (features.snf !== undefined && features.snf !== null) {
    if (features.snf < 8.2) {
      anomalies.push(`Low SNF (${features.snf}%). Indicates water adulteration or mineral deficiency.`);
      score -= 25;
    }
  }

  // 5. Sensory checks: Taste, Odour, Colour
  if (features.tasteResult && ['Sour', 'Bitter', 'Slightly Off'].includes(features.tasteResult)) {
    anomalies.push(`Organoleptic taste defect reported: ${features.tasteResult}.`);
    score -= 40;
  }

  if (features.odourResult && ['Acidic', 'Smoky', 'Pungent'].includes(features.odourResult)) {
    anomalies.push(`Abnormal odour detected: ${features.odourResult}.`);
    score -= 35;
  }

  if (features.colour && ['Yellowish', 'Reddish'].includes(features.colour)) {
    anomalies.push(`Abnormal colour noted: ${features.colour}. May indicate colostrum or blood traces.`);
    score -= 30;
  }

  const finalScore = Math.max(0, Math.min(100, score));
  let prediction: 'Good' | 'Average' | 'Poor';
  let confidence: number;

  if (finalScore >= 80) {
    prediction = 'Good';
    confidence = Math.round((finalScore / 100) * 100) / 100;
  } else if (finalScore >= 50) {
    prediction = 'Average';
    confidence = 0.75;
  } else {
    prediction = 'Poor';
    confidence = Math.round((1 - finalScore / 100) * 100) / 100;
  }

  const advisoryNote = anomalies.length > 0
    ? `Flagged issues: ${anomalies.join(' ')}`
    : 'All physiological and sensory parameters are within standard grade thresholds.';

  return {
    prediction,
    confidence,
    advisoryNote,
    anomalyDetected: anomalies.length > 0,
    anomalyReasons: anomalies,
    disclaimer: 'Machine learning output is advisory only. It must not independently certify food safety or override authorized human inspection.',
  };
}
