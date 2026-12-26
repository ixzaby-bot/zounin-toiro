export const POSTCARD_WIDTH = 1200;
export const POSTCARD_HEIGHT = 1776;

// For an illustrated design, set image to a module-relative URL under assets/postcards.
export const postcardTemplates = [
  {
    id: 'classic', label: '松と梅の年賀状',
    image: new URL('../assets/postcards/newyear-classic.png', import.meta.url),
    paper: '#fff2d7', ink: '#713429', accent: '#b47c35', motif: '#efd39a',
    text: {
      heading: {y: 350, width: 800},
      message: {y: 1350, width: 780},
      year: {y: 1550, width: 560}
    }
  },
  {
    id: 'sheep', label: 'ひつじと初日の出',
    image: new URL('../assets/postcards/newyear-sheep.png', import.meta.url),
    paper: '#fff2d7', ink: '#70382e', accent: '#c98527', motif: '#efd39a',
    text: {
      heading: {y: 388, width: 720},
      message: {y: 1350, width: 780},
      year: {y: 1540, width: 460}
    }
  },
  {
    id: 'warm', label: '水彩の松と南天',
    image: new URL('../assets/postcards/newyear-warm.png', import.meta.url),
    paper: '#fff2df', ink: '#713d35', accent: '#b57454', motif: '#efd2b4',
    text: {
      heading: {y: 350, width: 820},
      message: {y: 1350, width: 820},
      year: {y: 1550, width: 640}
    }
  },
  {id: 'vermilion', logo: {y:1680}, label: '朱と金', paper: '#fff4df', ink: '#77352e', accent: '#b17c32', motif: '#edc78d'}
];
