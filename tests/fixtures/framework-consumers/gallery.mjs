export const images = [
  { id: 'dock', title: 'Delivery dock', alt: 'Dock 14', src: '/scan.svg?dock' },
  {
    id: 'seal',
    title: 'Seal tag',
    alt: 'Seal 026491',
    src: '/scan.svg?seal',
    actions: ['download'],
  },
];

export const slides = images.map(({ id, title }) => ({ id, label: title }));
