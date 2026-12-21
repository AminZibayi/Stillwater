export type ChimeTimbreId = 'default_bell' | 'bamboo_chime' | 'singing_bowl' | 'warm_kalimba';

export interface ChimeTimbre {
  id: ChimeTimbreId;
  requiredStamps: number;
}

export const CHIME_TIMBRES: readonly ChimeTimbre[] = [
  {
    id: 'default_bell',
    requiredStamps: 0,
  },
  {
    id: 'bamboo_chime',
    requiredStamps: 3,
  },
  {
    id: 'singing_bowl',
    requiredStamps: 6,
  },
  {
    id: 'warm_kalimba',
    requiredStamps: 10,
  },
];

export function getChimeTimbre(id: string): ChimeTimbre {
  return CHIME_TIMBRES.find((timbre) => timbre.id === id) ?? CHIME_TIMBRES[0];
}
