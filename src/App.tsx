import { useState, useCallback, useEffect } from 'react';
import './App.css';

// ─── Types ───────────────────────────────────────────────────────────────────

type CellState = 'empty' | 'ship' | 'hit' | 'miss' | 'sunk';
type Orientation = 'horizontal' | 'vertical';
type GamePhase = 'placement' | 'playing' | 'gameOver';

interface Ship {
  name: string;
  size: number;
  placed: boolean;
  cells: [number, number][];
  sunk: boolean;
}

interface HuntTarget {
  row: number;
  col: number;
}

interface AIState {
  mode: 'hunt' | 'target';
  targets: HuntTarget[];
  hitStack: HuntTarget[];
  firstHit: HuntTarget | null;
  direction: 'up' | 'down' | 'left' | 'right' | null;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const BOARD_SIZE = 10;

const SHIP_DEFS: { name: string; size: number }[] = [
  { name: 'Carrier', size: 5 },
  { name: 'Battleship', size: 4 },
  { name: 'Cruiser', size: 3 },
  { name: 'Submarine', size: 3 },
  { name: 'Destroyer', size: 2 },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createEmptyBoard(): CellState[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => 'empty' as CellState)
  );
}

function createShips(): Ship[] {
  return SHIP_DEFS.map((d) => ({
    name: d.name,
    size: d.size,
    placed: false,
    cells: [],
    sunk: false,
  }));
}

function canPlaceShip(
  board: CellState[][],
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): boolean {
  for (let i = 0; i < size; i++) {
    const r = orientation === 'vertical' ? row + i : row;
    const c = orientation === 'horizontal' ? col + i : col;
    if (r >= BOARD_SIZE || c >= BOARD_SIZE) return false;
    if (board[r][c] !== 'empty') return false;
  }
  return true;
}

function placeShipOnBoard(
  board: CellState[][],
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): { board: CellState[][]; cells: [number, number][] } {
  const newBoard = board.map((r) => [...r]);
  const cells: [number, number][] = [];
  for (let i = 0; i < size; i++) {
    const r = orientation === 'vertical' ? row + i : row;
    const c = orientation === 'horizontal' ? col + i : col;
    newBoard[r][c] = 'ship';
    cells.push([r, c]);
  }
  return { board: newBoard, cells };
}

function placeShipsRandomly(): { board: CellState[][]; ships: Ship[] } {
  const board = createEmptyBoard();
  const ships = createShips();

  for (const ship of ships) {
    let placed = false;
    let attempts = 0;
    while (!placed && attempts < 1000) {
      attempts++;
      const orientation: Orientation =
        Math.random() < 0.5 ? 'horizontal' : 'vertical';
      const row = Math.floor(Math.random() * BOARD_SIZE);
      const col = Math.floor(Math.random() * BOARD_SIZE);
      if (canPlaceShip(board, row, col, ship.size, orientation)) {
        const result = placeShipOnBoard(board, row, col, ship.size, orientation);
        for (let i = 0; i < BOARD_SIZE; i++) {
          for (let j = 0; j < BOARD_SIZE; j++) {
            board[i][j] = result.board[i][j];
          }
        }
        ship.cells = result.cells;
        ship.placed = true;
        placed = true;
      }
    }
  }

  return { board, ships };
}

function checkSunk(ship: Ship, board: CellState[][]): boolean {
  return ship.cells.every(([r, c]) => board[r][c] === 'hit');
}

function markSunk(ship: Ship, board: CellState[][]): CellState[][] {
  const newBoard = board.map((r) => [...r]);
  for (const [r, c] of ship.cells) {
    newBoard[r][c] = 'sunk';
  }
  return newBoard;
}

function allShipsSunk(ships: Ship[]): boolean {
  return ships.every((s) => s.sunk);
}

// ─── AI Logic (Hunt/Target) ─────────────────────────────────────────────────

function initAIState(): AIState {
  return {
    mode: 'hunt',
    targets: [],
    hitStack: [],
    firstHit: null,
    direction: null,
  };
}

function getAdjacentCells(row: number, col: number): HuntTarget[] {
  const adj: HuntTarget[] = [];
  if (row > 0) adj.push({ row: row - 1, col });
  if (row < BOARD_SIZE - 1) adj.push({ row: row + 1, col });
  if (col > 0) adj.push({ row, col: col - 1 });
  if (col < BOARD_SIZE - 1) adj.push({ row, col: col + 1 });
  return adj;
}

function isValidTarget(row: number, col: number, board: CellState[][]): boolean {
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return false;
  return board[row][col] === 'empty' || board[row][col] === 'ship';
}

function aiChooseTarget(
  aiState: AIState,
  playerBoard: CellState[][]
): { row: number; col: number } {
  // Target mode: try from the target stack
  if (aiState.mode === 'target' && aiState.targets.length > 0) {
    const targets = [...aiState.targets];
    while (targets.length > 0) {
      const target = targets.pop()!;
      if (isValidTarget(target.row, target.col, playerBoard)) {
        return { row: target.row, col: target.col };
      }
    }
  }

  // Hunt mode: checkerboard pattern for efficiency
  const candidates: HuntTarget[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if ((r + c) % 2 === 0 && isValidTarget(r, c, playerBoard)) {
        candidates.push({ row: r, col: c });
      }
    }
  }
  // If no checkerboard cells left, try all remaining
  if (candidates.length === 0) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (isValidTarget(r, c, playerBoard)) {
          candidates.push({ row: r, col: c });
        }
      }
    }
  }

  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx];
}

function updateAIAfterShot(
  aiState: AIState,
  row: number,
  col: number,
  wasHit: boolean,
  wasSunk: boolean
): AIState {
  const newState = { ...aiState, targets: [...aiState.targets], hitStack: [...aiState.hitStack] };

  if (wasSunk) {
    newState.mode = newState.hitStack.length > 0 ? 'target' : 'hunt';
    newState.firstHit = null;
    newState.direction = null;
    newState.targets = [];
    for (const hit of newState.hitStack) {
      const adj = getAdjacentCells(hit.row, hit.col);
      for (const a of adj) {
        if (!newState.targets.some((t) => t.row === a.row && t.col === a.col)) {
          newState.targets.push(a);
        }
      }
    }
    return newState;
  }

  if (wasHit) {
    newState.hitStack.push({ row, col });
    newState.mode = 'target';

    if (newState.firstHit === null) {
      newState.firstHit = { row, col };
      const adj = getAdjacentCells(row, col);
      newState.targets = adj.filter((a) =>
        !newState.targets.some((t) => t.row === a.row && t.col === a.col)
      ).concat(newState.targets);
    } else {
      const fh = newState.firstHit;
      if (row === fh.row) {
        newState.targets = [];
        const minCol = Math.min(col, fh.col);
        const maxCol = Math.max(col, fh.col);
        if (minCol - 1 >= 0) newState.targets.push({ row, col: minCol - 1 });
        if (maxCol + 1 < BOARD_SIZE) newState.targets.push({ row, col: maxCol + 1 });
      } else if (col === fh.col) {
        newState.targets = [];
        const minRow = Math.min(row, fh.row);
        const maxRow = Math.max(row, fh.row);
        if (minRow - 1 >= 0) newState.targets.push({ row: minRow - 1, col });
        if (maxRow + 1 < BOARD_SIZE) newState.targets.push({ row: maxRow + 1, col });
      }
    }
  }

  return newState;
}

// ─── Components ──────────────────────────────────────────────────────────────

const COLUMN_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

function getCellColor(cell: CellState, isPlayerBoard: boolean, showShips: boolean): string {
  switch (cell) {
    case 'empty':
      return 'bg-sky-100 hover:bg-sky-200 border-sky-300';
    case 'ship':
      if (isPlayerBoard && showShips) return 'bg-slate-500 border-slate-600';
      return 'bg-sky-100 hover:bg-sky-200 border-sky-300';
    case 'hit':
      return 'bg-red-500 border-red-600';
    case 'miss':
      return 'bg-gray-300 border-gray-400';
    case 'sunk':
      return 'bg-red-800 border-red-900';
    default:
      return 'bg-sky-100 border-sky-300';
  }
}

function getCellContent(cell: CellState, isPlayerBoard: boolean, showShips: boolean): string {
  switch (cell) {
    case 'hit':
      return '\u{1F4A5}';
    case 'miss':
      return '\u2022';
    case 'sunk':
      return '\u{1F525}';
    case 'ship':
      if (isPlayerBoard && showShips) return '\u25A0';
      return '';
    default:
      return '';
  }
}

function Board({
  board,
  title,
  isPlayerBoard,
  showShips,
  onCellClick,
  hoverCells,
  hoverValid,
  onCellHover,
  onCellLeave,
  disabled,
}: {
  board: CellState[][];
  title: string;
  isPlayerBoard: boolean;
  showShips: boolean;
  onCellClick?: (row: number, col: number) => void;
  hoverCells?: [number, number][];
  hoverValid?: boolean;
  onCellHover?: (row: number, col: number) => void;
  onCellLeave?: () => void;
  disabled?: boolean;
}) {
  const isHoverCell = (r: number, c: number) =>
    hoverCells?.some(([hr, hc]) => hr === r && hc === c) ?? false;

  return (
    <div className="flex flex-col items-center">
      <h2 className="text-lg font-bold mb-2 text-white tracking-wide">{title}</h2>
      <div className="inline-block">
        <div className="flex">
          <div className="w-8 h-8" />
          {COLUMN_LABELS.map((label) => (
            <div
              key={label}
              className="w-8 h-8 flex items-center justify-center text-xs font-semibold text-sky-200"
            >
              {label}
            </div>
          ))}
        </div>
        {board.map((row, r) => (
          <div key={r} className="flex">
            <div className="w-8 h-8 flex items-center justify-center text-xs font-semibold text-sky-200">
              {r + 1}
            </div>
            {row.map((cell, c) => {
              const hovering = isHoverCell(r, c);
              let extraClass = '';
              if (hovering) {
                extraClass = hoverValid
                  ? 'ring-2 ring-green-400 bg-green-300'
                  : 'ring-2 ring-red-400 bg-red-300';
              }
              const clickable =
                !disabled &&
                onCellClick &&
                (cell === 'empty' || cell === 'ship');

              return (
                <div
                  key={c}
                  className={`w-8 h-8 border flex items-center justify-center text-sm transition-all duration-150 select-none ${
                    clickable ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    hovering ? extraClass : getCellColor(cell, isPlayerBoard, showShips)
                  }`}
                  onClick={() => clickable && onCellClick?.(r, c)}
                  onMouseEnter={() => onCellHover?.(r, c)}
                  onMouseLeave={() => onCellLeave?.()}
                >
                  {hovering ? '' : getCellContent(cell, isPlayerBoard, showShips)}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function ShipList({
  ships,
  currentIndex,
  isPlacement,
}: {
  ships: Ship[];
  currentIndex?: number;
  isPlacement: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      {ships.map((ship, i) => {
        let statusClass = 'text-gray-400';
        let statusText = '';
        if (isPlacement) {
          if (ship.placed) {
            statusClass = 'text-green-400';
            statusText = ' placed';
          } else if (i === currentIndex) {
            statusClass = 'text-yellow-300 font-bold';
            statusText = ' placing';
          }
        } else {
          if (ship.sunk) {
            statusClass = 'text-red-400 line-through';
            statusText = ' sunk';
          } else {
            statusClass = 'text-sky-200';
          }
        }
        return (
          <div key={ship.name} className={`text-sm ${statusClass} flex items-center gap-2`}>
            <span className="w-24">{ship.name}</span>
            <span className="flex gap-0.5">
              {Array.from({ length: ship.size }).map((_, idx) => (
                <span
                  key={idx}
                  className={`inline-block w-4 h-4 border ${
                    ship.sunk
                      ? 'bg-red-700 border-red-800'
                      : ship.placed
                      ? 'bg-slate-400 border-slate-500'
                      : 'bg-slate-600 border-slate-700'
                  }`}
                />
              ))}
            </span>
            <span className="text-xs">{statusText}</span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────

function App() {
  const [gamePhase, setGamePhase] = useState<GamePhase>('placement');
  const [playerBoard, setPlayerBoard] = useState<CellState[][]>(createEmptyBoard);
  const [playerShips, setPlayerShips] = useState<Ship[]>(createShips);
  const [aiBoard, setAiBoard] = useState<CellState[][]>(createEmptyBoard);
  const [aiShips, setAiShips] = useState<Ship[]>(createShips);
  const [currentShipIndex, setCurrentShipIndex] = useState(0);
  const [orientation, setOrientation] = useState<Orientation>('horizontal');
  const [hoverCells, setHoverCells] = useState<[number, number][]>([]);
  const [hoverValid, setHoverValid] = useState(false);
  const [isPlayerTurn, setIsPlayerTurn] = useState(true);
  const [aiState, setAiState] = useState<AIState>(initAIState);
  const [message, setMessage] = useState('Place your ships! Click on the grid to place.');
  const [winner, setWinner] = useState<'player' | 'ai' | null>(null);
  const [playerShotsFired, setPlayerShotsFired] = useState(0);
  const [aiShotsFired, setAiShotsFired] = useState(0);

  useEffect(() => {
    const { board, ships } = placeShipsRandomly();
    setAiBoard(board);
    setAiShips(ships);
  }, []);

  // ── Placement ──────────────────────────────────────────────────────────────

  const handlePlacementHover = useCallback(
    (row: number, col: number) => {
      if (gamePhase !== 'placement' || currentShipIndex >= playerShips.length) return;
      const ship = playerShips[currentShipIndex];
      const cells: [number, number][] = [];
      const valid = canPlaceShip(playerBoard, row, col, ship.size, orientation);
      for (let i = 0; i < ship.size; i++) {
        const r = orientation === 'vertical' ? row + i : row;
        const c = orientation === 'horizontal' ? col + i : col;
        if (r < BOARD_SIZE && c < BOARD_SIZE) cells.push([r, c]);
      }
      setHoverCells(cells);
      setHoverValid(valid);
    },
    [gamePhase, currentShipIndex, playerShips, playerBoard, orientation]
  );

  const handlePlacementClick = useCallback(
    (row: number, col: number) => {
      if (gamePhase !== 'placement' || currentShipIndex >= playerShips.length) return;
      const ship = playerShips[currentShipIndex];
      if (!canPlaceShip(playerBoard, row, col, ship.size, orientation)) return;

      const { board, cells } = placeShipOnBoard(
        playerBoard,
        row,
        col,
        ship.size,
        orientation
      );
      setPlayerBoard(board);

      const newShips = [...playerShips];
      newShips[currentShipIndex] = { ...ship, placed: true, cells };
      setPlayerShips(newShips);

      const nextIndex = currentShipIndex + 1;
      setCurrentShipIndex(nextIndex);
      setHoverCells([]);

      if (nextIndex >= SHIP_DEFS.length) {
        setGamePhase('playing');
        setMessage('All ships placed! Your turn \u2014 click on the enemy grid to fire!');
      } else {
        setMessage(
          `Place your ${SHIP_DEFS[nextIndex].name} (${SHIP_DEFS[nextIndex].size} cells). Press R to rotate.`
        );
      }
    },
    [gamePhase, currentShipIndex, playerShips, playerBoard, orientation]
  );

  const handleRandomPlacement = useCallback(() => {
    const { board, ships } = placeShipsRandomly();
    setPlayerBoard(board);
    setPlayerShips(ships);
    setCurrentShipIndex(SHIP_DEFS.length);
    setGamePhase('playing');
    setMessage('Ships placed randomly! Your turn \u2014 click on the enemy grid to fire!');
    setHoverCells([]);
  }, []);

  // ── Keyboard ───────────────────────────────────────────────────────────────

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        if (gamePhase === 'placement') {
          setOrientation((prev) => (prev === 'horizontal' ? 'vertical' : 'horizontal'));
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [gamePhase]);

  // ── Player Attack ──────────────────────────────────────────────────────────

  const handlePlayerAttack = useCallback(
    (row: number, col: number) => {
      if (gamePhase !== 'playing' || !isPlayerTurn || winner) return;
      const cell = aiBoard[row][col];
      if (cell === 'hit' || cell === 'miss' || cell === 'sunk') return;

      const newBoard = aiBoard.map((r) => [...r]);
      let hitShipName = '';
      let sunkShipName = '';

      if (cell === 'ship') {
        newBoard[row][col] = 'hit';
        const newAiShips = aiShips.map((s) => {
          if (!s.sunk && s.cells.some(([sr, sc]) => sr === row && sc === col)) {
            hitShipName = s.name;
            if (checkSunk(s, newBoard)) {
              sunkShipName = s.name;
              const sunkBoard = markSunk(s, newBoard);
              for (let i = 0; i < BOARD_SIZE; i++) {
                for (let j = 0; j < BOARD_SIZE; j++) {
                  newBoard[i][j] = sunkBoard[i][j];
                }
              }
              return { ...s, sunk: true };
            }
          }
          return s;
        });
        setAiShips(newAiShips);
        setAiBoard(newBoard);
        setPlayerShotsFired((prev) => prev + 1);

        if (allShipsSunk(newAiShips)) {
          setWinner('player');
          setGamePhase('gameOver');
          setMessage('\u{1F389} You WIN! All enemy ships destroyed!');
          return;
        }

        if (sunkShipName) {
          setMessage(`Direct hit! You sunk the enemy's ${sunkShipName}!`);
        } else {
          setMessage(`Hit on ${hitShipName}!`);
        }
      } else {
        newBoard[row][col] = 'miss';
        setAiBoard(newBoard);
        setPlayerShotsFired((prev) => prev + 1);
        setMessage('Miss! AI is thinking...');
      }

      setIsPlayerTurn(false);
    },
    [gamePhase, isPlayerTurn, winner, aiBoard, aiShips]
  );

  // ── AI Turn ────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (gamePhase !== 'playing' || isPlayerTurn || winner) return;

    const timeout = setTimeout(() => {
      const { row, col } = aiChooseTarget(aiState, playerBoard);
      const newBoard = playerBoard.map((r) => [...r]);
      const cell = newBoard[row][col];
      let wasHit = false;
      let wasSunk = false;
      let sunkShipName = '';

      if (cell === 'ship') {
        newBoard[row][col] = 'hit';
        wasHit = true;

        const newPlayerShips = playerShips.map((s) => {
          if (!s.sunk && s.cells.some(([sr, sc]) => sr === row && sc === col)) {
            if (checkSunk(s, newBoard)) {
              wasSunk = true;
              sunkShipName = s.name;
              const sunkBoard = markSunk(s, newBoard);
              for (let i = 0; i < BOARD_SIZE; i++) {
                for (let j = 0; j < BOARD_SIZE; j++) {
                  newBoard[i][j] = sunkBoard[i][j];
                }
              }
              return { ...s, sunk: true };
            }
          }
          return s;
        });

        setPlayerShips(newPlayerShips);
        setPlayerBoard(newBoard);
        setAiShotsFired((prev) => prev + 1);

        if (allShipsSunk(newPlayerShips)) {
          setWinner('ai');
          setGamePhase('gameOver');
          setMessage('\u{1F480} You LOSE! The AI destroyed all your ships!');
          const newAiState = updateAIAfterShot(aiState, row, col, wasHit, wasSunk);
          setAiState(newAiState);
          return;
        }

        if (wasSunk) {
          const sunkCellSet = new Set(
            playerShips
              .filter((s) => s.cells.some(([sr, sc]) => sr === row && sc === col))
              .flatMap((s) => s.cells.map(([r2, c2]) => `${r2},${c2}`))
          );
          const newAiState = updateAIAfterShot(aiState, row, col, wasHit, wasSunk);
          newAiState.hitStack = newAiState.hitStack.filter(
            (h) => !sunkCellSet.has(`${h.row},${h.col}`)
          );
          setAiState(newAiState);
          setMessage(`AI sunk your ${sunkShipName}! Your turn.`);
        } else {
          const newAiState = updateAIAfterShot(aiState, row, col, wasHit, wasSunk);
          setAiState(newAiState);
          setMessage(`AI hit your ship at ${COLUMN_LABELS[col]}${row + 1}! Your turn.`);
        }
      } else {
        newBoard[row][col] = 'miss';
        setPlayerBoard(newBoard);
        setAiShotsFired((prev) => prev + 1);
        const newAiState = updateAIAfterShot(aiState, row, col, false, false);
        setAiState(newAiState);
        setMessage(`AI missed at ${COLUMN_LABELS[col]}${row + 1}. Your turn!`);
      }

      setIsPlayerTurn(true);
    }, 700);

    return () => clearTimeout(timeout);
  }, [gamePhase, isPlayerTurn, winner, aiState, playerBoard, playerShips]);

  // ── Reset ──────────────────────────────────────────────────────────────────

  const handleReset = useCallback(() => {
    setPlayerBoard(createEmptyBoard());
    setPlayerShips(createShips());
    const { board, ships } = placeShipsRandomly();
    setAiBoard(board);
    setAiShips(ships);
    setCurrentShipIndex(0);
    setOrientation('horizontal');
    setHoverCells([]);
    setHoverValid(false);
    setIsPlayerTurn(true);
    setAiState(initAIState());
    setGamePhase('placement');
    setWinner(null);
    setMessage('Place your ships! Click on the grid to place.');
    setPlayerShotsFired(0);
    setAiShotsFired(0);
  }, []);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-blue-950 to-slate-900 text-white">
      {/* Header */}
      <div className="text-center py-6">
        <h1 className="text-4xl font-extrabold tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500 mb-1">
          BATTLESHIP
        </h1>
        <p className="text-sky-300 text-sm">Naval Combat Strategy Game</p>
      </div>

      {/* Message Bar */}
      <div className="max-w-3xl mx-auto mb-6 px-4">
        <div
          className={`text-center py-3 px-4 rounded-lg text-sm font-semibold ${
            winner === 'player'
              ? 'bg-green-700 text-green-100'
              : winner === 'ai'
              ? 'bg-red-700 text-red-100'
              : 'bg-slate-700 text-sky-200'
          }`}
        >
          {message}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex flex-col items-center gap-8 px-4 pb-12">
        {/* Placement Controls */}
        {gamePhase === 'placement' && (
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() =>
                setOrientation((o) => (o === 'horizontal' ? 'vertical' : 'horizontal'))
              }
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-semibold transition-colors"
            >
              Rotate (R) &mdash; {orientation === 'horizontal' ? '\u2192 Horizontal' : '\u2193 Vertical'}
            </button>
            <button
              onClick={handleRandomPlacement}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm font-semibold transition-colors"
            >
              Random Placement
            </button>
          </div>
        )}

        {/* Game Over Controls */}
        {gamePhase === 'gameOver' && (
          <button
            onClick={handleReset}
            className="px-6 py-3 bg-green-600 hover:bg-green-500 rounded-lg text-lg font-bold transition-colors"
          >
            Play Again
          </button>
        )}

        {/* Boards */}
        <div className="flex flex-wrap justify-center gap-12">
          {/* Player Board */}
          <div>
            <Board
              board={playerBoard}
              title="Your Fleet"
              isPlayerBoard={true}
              showShips={true}
              onCellClick={gamePhase === 'placement' ? handlePlacementClick : undefined}
              hoverCells={gamePhase === 'placement' ? hoverCells : undefined}
              hoverValid={gamePhase === 'placement' ? hoverValid : undefined}
              onCellHover={gamePhase === 'placement' ? handlePlacementHover : undefined}
              onCellLeave={
                gamePhase === 'placement' ? () => setHoverCells([]) : undefined
              }
              disabled={gamePhase === 'playing' || gamePhase === 'gameOver'}
            />
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-sky-300 mb-2">Your Ships</h3>
              <ShipList
                ships={playerShips}
                currentIndex={currentShipIndex}
                isPlacement={gamePhase === 'placement'}
              />
            </div>
          </div>

          {/* AI Board */}
          <div>
            <Board
              board={aiBoard}
              title="Enemy Waters"
              isPlayerBoard={false}
              showShips={false}
              onCellClick={gamePhase === 'playing' ? handlePlayerAttack : undefined}
              disabled={
                gamePhase !== 'playing' || !isPlayerTurn || winner !== null
              }
            />
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-sky-300 mb-2">Enemy Ships</h3>
              <ShipList ships={aiShips} isPlacement={false} />
            </div>
          </div>
        </div>

        {/* Stats */}
        {gamePhase !== 'placement' && (
          <div className="flex gap-8 text-sm text-sky-300">
            <div>
              Your shots: <span className="font-bold text-white">{playerShotsFired}</span>
            </div>
            <div>
              AI shots: <span className="font-bold text-white">{aiShotsFired}</span>
            </div>
            <div>
              Turn:{' '}
              <span className="font-bold text-white">
                {winner
                  ? 'Game Over'
                  : isPlayerTurn
                  ? 'Your Turn'
                  : 'AI Thinking...'}
              </span>
            </div>
          </div>
        )}

        {/* Legend */}
        <div className="flex flex-wrap justify-center gap-4 text-xs text-sky-300 mt-4">
          <div className="flex items-center gap-1">
            <span className="inline-block w-4 h-4 bg-sky-100 border border-sky-300" /> Water
          </div>
          <div className="flex items-center gap-1">
            <span className="inline-block w-4 h-4 bg-slate-500 border border-slate-600" /> Ship
          </div>
          <div className="flex items-center gap-1">
            <span className="inline-block w-4 h-4 bg-red-500 border border-red-600" /> Hit
          </div>
          <div className="flex items-center gap-1">
            <span className="inline-block w-4 h-4 bg-gray-300 border border-gray-400" /> Miss
          </div>
          <div className="flex items-center gap-1">
            <span className="inline-block w-4 h-4 bg-red-800 border border-red-900" /> Sunk
          </div>
        </div>

        {/* Reset during game */}
        {gamePhase === 'playing' && (
          <button
            onClick={handleReset}
            className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm transition-colors mt-2"
          >
            Restart Game
          </button>
        )}
      </div>
    </div>
  );
}

export default App
