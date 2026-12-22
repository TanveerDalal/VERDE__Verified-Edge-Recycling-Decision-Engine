// The on-phone scan model: the same EfficientNet-B0 file the Pi runs (model_b0_3_t3_seed42.pte).
// The app downloads it once from the project's GitHub repo, then keeps it on the phone.
//
// Preprocessing copies the Pi (Pi/classifier.py + pi/camera.py), step for step:
//   centre-crop to a square -> shrink to 224 x 224 -> divide by 255 -> subtract the ImageNet mean -> divide by the ImageNet std
// The library does "pixel * alpha + beta" per colour channel, so:
//   alpha = 1 / (255 * std)      beta = -mean / std

import type { ClassifierModel } from 'react-native-executorch';

/** The model's eight outputs, in the same order as the Pi's class_names.json. */
export const CLASS_IDS = ['food_garden', 'general', 'glass', 'metal', 'paper_card', 'plastic', 'special', 'textile'] as const;
export type ClassId = (typeof CLASS_IDS)[number];

const MODEL_URL =
  'https://raw.githubusercontent.com/TanveerDalal/verde__verified-edge-recycling-decision-engine/master/models/model_b0_3_t3_seed42.pte';

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

// Created once, so the model is not reloaded on every render.
export const SCAN_MODEL: ClassifierModel<ClassId> = {
  modelPath: MODEL_URL,
  modelOpts: {
    resizeMode: 'crop', // centre square, like the Pi
    interpolation: 'area', // smooth shrink, the closest match to the Pi's resize for big photos
    normalizeOpts: {
      alpha: STD.map((s) => 1 / (255 * s)),
      beta: MEAN.map((m, i) => -m / STD[i]!),
    },
    labels: CLASS_IDS,
  },
};
