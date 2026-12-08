import { Game } from './game';

// Punto de entrada: crea el juego. Todo lo demás vive en game.ts.
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const game = new Game(canvas, ui);

// Guardar al cerrar la pestaña
addEventListener('beforeunload', () => { if (game.running) game.save(true); });
addEventListener('visibilitychange', () => { if (document.hidden && game.running) game.save(true); });

// Para pruebas desde la consola del navegador
(window as unknown as { game: Game }).game = game;
