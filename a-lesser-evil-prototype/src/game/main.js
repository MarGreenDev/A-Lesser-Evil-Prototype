import { Game as MainGame } from './scenes/Game';
import { AUTO, Scale, Game } from 'phaser';

// Find out more information about the Game Config at:
// https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
const config = {
    type: AUTO,
    // The logical canvas stays at this size; Scale.FIT shrinks or enlarges it
    // to fit the parent while preserving its 4:3 shape.
    width: 1024,
    height: 768,
    parent: 'game-container',
    backgroundColor: '#202521',
    // Pixel art disables smoothing so enlarged pixels stay crisp.
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    input: { gamepad: true },
    scale: {
        mode: Scale.FIT,
        autoCenter: Scale.CENTER_BOTH
    },
    // One Scene contains the map, actors, HUD, intro, and ending.
    scene: [
        MainGame
    ]
};

const StartGame = (parent) => {
    return new Game({ ...config, parent });
}

export default StartGame;
