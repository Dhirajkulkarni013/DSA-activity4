import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  HelpCircle,
  RotateCcw,
  Zap,
  Pause,
  Shuffle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CoachMessage,
  Coord,
  GameStats,
  MazeCell,
  MazeSize,
  ScreenView,
  StackFrame,
} from './types/game';
import {
  formatStackLabel,
  generateMaze,
  getUnvisitedNeighbors,
  resetMazeExploration,
} from './utils/mazeGenerator';
import { soundFx } from './utils/soundFx';
import { MazeBoard } from './components/MazeBoard';
import { StackPanel } from './components/StackPanel';
import { StatsStrip } from './components/StatsStrip';
import { HomeScreen } from './components/HomeScreen';
import { HowToPlayModal } from './components/HowToPlayModal';
import { VictoryModal } from './components/VictoryModal';

const DEFAULT_SIZE: MazeSize = 6;

function buildInitialStack(size: MazeSize): StackFrame[] {
  return [
    {
      row: 0,
      col: 0,
      id: '0,0',
      label: formatStackLabel(0, 0, size),
    },
  ];
}

function createInitialCoachMessage(): CoachMessage {
  return {
    type: 'INIT',
    title: 'Spider Ready at Entrance A (0,0)',
    detail:
      'In Depth-First Search (DFS), the Stack holds your active trail. Click PUSH (or a dotted neighbor cell) to explore forward!',
  };
}

export default function App() {
  const [screen, setScreen] = useState<ScreenView>('PLAYING');
  const [mazeSize, setMazeSize] = useState<MazeSize>(DEFAULT_SIZE);
  const [grid, setGrid] = useState<MazeCell[][]>(() => generateMaze(DEFAULT_SIZE));
  const [stack, setStack] = useState<StackFrame[]>(() => buildInitialStack(DEFAULT_SIZE));
  const [stats, setStats] = useState<GameStats>({
    pushCount: 0,
    popCount: 0,
    visitedCount: 1,
    deadEndCount: 0,
  });
  const [isVictory, setIsVictory] = useState(false);
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [isAutoSolving, setIsAutoSolving] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [isBacktracking, setIsBacktracking] = useState(false);
  const [coachMessage, setCoachMessage] = useState<CoachMessage>(createInitialCoachMessage);

  const moveAnimTimerRef = useRef<number | null>(null);
  const visitSeqRef = useRef<number>(1);

  const triggerMoveAnimation = useCallback((backtracking: boolean) => {
    if (moveAnimTimerRef.current !== null) {
      window.clearTimeout(moveAnimTimerRef.current);
    }
    setIsMoving(true);
    setIsBacktracking(backtracking);
    moveAnimTimerRef.current = window.setTimeout(() => {
      setIsMoving(false);
      setIsBacktracking(false);
    }, 240);
  }, []);

  useEffect(() => {
    return () => {
      if (moveAnimTimerRef.current !== null) {
        window.clearTimeout(moveAnimTimerRef.current);
      }
    };
  }, []);

  const currentTop = stack[stack.length - 1];
  const unvisitedNeighbors = useMemo(
    () => getUnvisitedNeighbors(grid, currentTop.row, currentTop.col),
    [grid, currentTop.row, currentTop.col]
  );
  const unvisitedNeighborKeys = useMemo(
    () => new Set(unvisitedNeighbors.map((n) => `${n.row},${n.col}`)),
    [unvisitedNeighbors]
  );

  const currentCell = grid[currentTop.row]?.[currentTop.col];
  const isAtDeadEnd = !isVictory && unvisitedNeighbors.length === 0;

  const derivedStats = useMemo<GameStats>(() => {
    let visited = 0;
    for (const row of grid) {
      for (const cell of row) {
        if (cell.visited) visited++;
      }
    }
    return {
      ...stats,
      visitedCount: visited,
    };
  }, [grid, stats]);

  const handleResetMaze = useCallback(() => {
    setIsAutoSolving(false);
    setIsVictory(false);
    setShowVictoryModal(false);
    visitSeqRef.current = 1;
    setGrid((prev) => resetMazeExploration(prev));
    setStack(buildInitialStack(mazeSize));
    setStats({
      pushCount: 0,
      popCount: 0,
      visitedCount: 1,
      deadEndCount: 0,
    });
    setCoachMessage(createInitialCoachMessage());
  }, [mazeSize]);

  const handleGenerateNewMaze = useCallback((targetSize: MazeSize = mazeSize) => {
    setIsAutoSolving(false);
    setIsVictory(false);
    setShowVictoryModal(false);
    visitSeqRef.current = 1;
    setMazeSize(targetSize);
    setGrid(generateMaze(targetSize));
    setStack(buildInitialStack(targetSize));
    setStats({
      pushCount: 0,
      popCount: 0,
      visitedCount: 1,
      deadEndCount: 0,
    });
    setCoachMessage(createInitialCoachMessage());
    setScreen('PLAYING');
  }, [mazeSize]);

  const handlePushCell = useCallback(
    (targetCoord?: Coord) => {
      if (isVictory) return;

      const top = stack[stack.length - 1];
      const available = getUnvisitedNeighbors(grid, top.row, top.col);

      if (available.length === 0) {
        // Mark current cell as a red dead end if not already marked
        const alreadyDead = grid[top.row][top.col].isDeadEnd;
        if (!alreadyDead) {
          setGrid((prev) =>
            prev.map((r, rIdx) =>
              rIdx === top.row
                ? r.map((c, cIdx) => (cIdx === top.col ? { ...c, isDeadEnd: true } : c))
                : r
            )
          );
          setStats((prev) => ({
            ...prev,
            deadEndCount: prev.deadEndCount + 1,
          }));
        }
        soundFx.playDeadEnd();
        setCoachMessage({
          type: 'DEAD_END',
          title: `Dead End Reached at ${top.label}!`,
          detail:
            'No unvisited neighbors remain from this cell. Click POP to remove it from the TOP of the Stack and backtrack!',
        });
        return;
      }

      const chosen = targetCoord
        ? available.find((n) => n.row === targetCoord.row && n.col === targetCoord.col)
        : available[0];

      if (!chosen) return;

      visitSeqRef.current += 1;
      const nextSeq = visitSeqRef.current;
      const nextLabel = formatStackLabel(chosen.row, chosen.col, mazeSize);
      const nextFrame: StackFrame = {
        row: chosen.row,
        col: chosen.col,
        id: `${chosen.row},${chosen.col}-${nextSeq}`,
        label: nextLabel,
      };

      const nextGrid = grid.map((r, rIdx) =>
        rIdx === chosen.row
          ? r.map((c, cIdx) =>
              cIdx === chosen.col ? { ...c, visited: true, visitOrder: nextSeq } : c
            )
          : r
      );

      setGrid(nextGrid);
      setStack((prev) => [...prev, nextFrame]);
      triggerMoveAnimation(false);

      const reachedExit = chosen.isExit;
      const remainingFromNext = getUnvisitedNeighbors(nextGrid, chosen.row, chosen.col);

      if (reachedExit) {
        setStats((prev) => ({
          ...prev,
          pushCount: prev.pushCount + 1,
          visitedCount: prev.visitedCount + 1,
        }));
        setIsVictory(true);
        setIsAutoSolving(false);
        soundFx.playVictory();
        setCoachMessage({
          type: 'VICTORY',
          title: 'Exit B Reached — Spider is Free!',
          detail:
            'Every cell remaining in the Stack from bottom A (0,0) to TOP B forms the exact valid escape path!',
        });
        window.setTimeout(() => {
          setShowVictoryModal(true);
        }, 420);
        return;
      }

      if (remainingFromNext.length === 0) {
        // Immediately mark leaf dead-end red so user sees why they need to POP
        const markedDeadGrid = nextGrid.map((r, rIdx) =>
          rIdx === chosen.row
            ? r.map((c, cIdx) => (cIdx === chosen.col ? { ...c, isDeadEnd: true } : c))
            : r
        );
        setGrid(markedDeadGrid);
        setStats((prev) => ({
          ...prev,
          pushCount: prev.pushCount + 1,
          visitedCount: prev.visitedCount + 1,
          deadEndCount: prev.deadEndCount + 1,
        }));
        soundFx.playDeadEnd();
        setCoachMessage({
          type: 'DEAD_END',
          title: `PUSH ${nextLabel} → Dead End!`,
          detail: `${nextLabel} was pushed onto TOP, but all exits are walls or visited. Click POP to backtrack!`,
        });
      } else {
        setStats((prev) => ({
          ...prev,
          pushCount: prev.pushCount + 1,
          visitedCount: prev.visitedCount + 1,
        }));
        soundFx.playPush();
        setCoachMessage({
          type: 'PUSH',
          title: `PUSH ${nextLabel} onto Stack`,
          detail: `Spider moved from ${top.label} to ${nextLabel}. ${remainingFromNext.length} unvisited path${
            remainingFromNext.length > 1 ? 's' : ''
          } available from here.`,
        });
      }
    },
    [grid, isVictory, mazeSize, stack, triggerMoveAnimation]
  );

  const handlePop = useCallback(() => {
    if (isVictory) return;

    if (stack.length <= 1) {
      setCoachMessage({
        type: 'AT_START',
        title: 'At Entrance A (0,0)',
        detail:
          'A (0,0) is the base of the Stack and cannot be popped. Click PUSH to explore an open corridor!',
      });
      return;
    }

    const popped = stack[stack.length - 1];
    const previous = stack[stack.length - 2];

    // Mark popped cell as dead-end/exhausted if it had no unvisited neighbors
    const poppedUnvisited = getUnvisitedNeighbors(grid, popped.row, popped.col);
    const wasAlreadyDead = grid[popped.row][popped.col].isDeadEnd;
    let addedDeadEnd = 0;

    if (poppedUnvisited.length === 0 && !wasAlreadyDead && !grid[popped.row][popped.col].isEntrance) {
      addedDeadEnd = 1;
      setGrid((prev) =>
        prev.map((r, rIdx) =>
          rIdx === popped.row
            ? r.map((c, cIdx) => (cIdx === popped.col ? { ...c, isDeadEnd: true } : c))
            : r
        )
      );
    } else if (poppedUnvisited.length > 0 && !grid[popped.row][popped.col].isEntrance) {
      // If popped manually before exhausting all branches, allow re-entering later
      setGrid((prev) =>
        prev.map((r, rIdx) =>
          rIdx === popped.row
            ? r.map((c, cIdx) =>
                cIdx === popped.col ? { ...c, visited: false, visitOrder: null } : c
              )
            : r
        )
      );
    }

    setStack((prev) => prev.slice(0, -1));
    setStats((prev) => ({
      ...prev,
      popCount: prev.popCount + 1,
      deadEndCount: prev.deadEndCount + addedDeadEnd,
    }));
    triggerMoveAnimation(true);
    soundFx.playPop();

    const prevNeighbors = getUnvisitedNeighbors(grid, previous.row, previous.col);
    setCoachMessage({
      type: 'POP',
      title: `POP ${popped.label} → Backtracked to ${previous.label}`,
      detail:
        prevNeighbors.length > 0
          ? `LIFO removed ${popped.label} from TOP. ${previous.label} has ${prevNeighbors.length} unexplored neighbor${
              prevNeighbors.length > 1 ? 's' : ''
            } — click PUSH to try it!`
          : `LIFO removed ${popped.label}. ${previous.label} also has no unvisited neighbors — click POP again to keep backtracking.`,
    });
  }, [grid, isVictory, stack, triggerMoveAnimation]);

  // Auto-Solve Stepper using exact DFS PUSH/POP rules
  useEffect(() => {
    if (!isAutoSolving || isVictory || screen !== 'PLAYING') return;

    const timer = window.setTimeout(() => {
      const top = stack[stack.length - 1];
      const neighbors = getUnvisitedNeighbors(grid, top.row, top.col);

      if (neighbors.length > 0) {
        handlePushCell(neighbors[0]);
      } else if (stack.length > 1) {
        handlePop();
      } else {
        setIsAutoSolving(false);
      }
    }, 340);

    return () => window.clearTimeout(timer);
  }, [grid, handlePop, handlePushCell, isAutoSolving, isVictory, screen, stack]);

  // Keyboard shortcuts during gameplay
  useEffect(() => {
    if (screen !== 'PLAYING' || showHowToPlay || showVictoryModal) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isAutoSolving) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePushCell();
      } else if (e.key === 'Backspace' || e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handlePop();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleResetMaze();
      } else if (
        e.key === 'ArrowRight' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowUp'
      ) {
        const delta =
          e.key === 'ArrowRight'
            ? { dr: 0, dc: 1 }
            : e.key === 'ArrowDown'
              ? { dr: 1, dc: 0 }
              : e.key === 'ArrowLeft'
                ? { dr: 0, dc: -1 }
                : { dr: -1, dc: 0 };
        const nr = currentTop.row + delta.dr;
        const nc = currentTop.col + delta.dc;
        if (unvisitedNeighborKeys.has(`${nr},${nc}`)) {
          e.preventDefault();
          handlePushCell({ row: nr, col: nc });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentTop.col,
    currentTop.row,
    handlePop,
    handlePushCell,
    handleResetMaze,
    isAutoSolving,
    screen,
    showHowToPlay,
    showVictoryModal,
    unvisitedNeighborKeys,
  ]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundFx.setMuted(next);
  };

  const toggleAutoSolve = () => {
    if (isVictory) return;
    setIsAutoSolving((prev) => {
      const next = !prev;
      setCoachMessage({
        type: next ? 'AUTO_START' : 'AUTO_PAUSE',
        title: next ? 'Auto Solve Running (DFS)' : 'Auto Solve Paused',
        detail: next
          ? 'Watch how Depth-First Search uses PUSH to explore deep paths and POP to backtrack from red dead ends.'
          : 'Auto Solve paused. Continue manually with PUSH and POP or resume anytime.',
      });
      return next;
    });
  };

  if (screen === 'HOME') {
    return (
      <>
        <HomeScreen
          selectedSize={mazeSize}
          hasActiveProgress={stats.pushCount > 0 || stats.popCount > 0}
          onSelectSize={(size) => {
            if (size !== mazeSize) {
              handleGenerateNewMaze(size);
              setScreen('HOME');
            }
          }}
          onStartNewGame={(size) => handleGenerateNewMaze(size)}
          onResumeGame={() => setScreen('PLAYING')}
          onOpenHowToPlay={() => setShowHowToPlay(true)}
        />
        <HowToPlayModal isOpen={showHowToPlay} onClose={() => setShowHowToPlay(false)} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,#1f7a3f_0%,#14532d_65%,#0d3b1e_100%)] text-stone-900 flex flex-col">
      {/* Top Game Navigation & Action Bar */}
      <header className="w-full max-w-[1220px] mx-auto px-4 sm:px-6 pt-4 pb-2">
        <div className="bg-[#FFFDF5] rounded-2xl border-2 border-[#4A2511] shadow-[0_10px_24px_rgba(0,0,0,0.28)] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* Zone 1: Brand */}
          <div className="flex items-baseline gap-3 whitespace-nowrap shrink-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#3B1E0D]">
              FREEDOX
            </h1>
            <span className="hidden sm:inline text-sm font-medium text-stone-600">
              Free the Spider · Stack &amp; DFS ({mazeSize}×{mazeSize})
            </span>
          </div>

          {/* Zone 2 & 3: Game Controls */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                setIsAutoSolving(false);
                setScreen('HOME');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-900 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Home className="w-4 h-4" aria-hidden="true" />
              <span>HOME</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHowToPlay(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-950 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" aria-hidden="true" />
              <span>HOW TO PLAY</span>
            </button>

            <button
              type="button"
              onClick={toggleAutoSolve}
              disabled={isVictory}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold text-xs sm:text-sm text-white shadow-[0_3px_0_rgba(0,0,0,0.3)] active:translate-y-0.5 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isAutoSolving
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : 'bg-indigo-600 hover:bg-indigo-500'
              }`}
            >
              {isAutoSolving ? (
                <>
                  <Pause className="w-4 h-4" aria-hidden="true" />
                  <span>PAUSE AUTO</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>AUTO SOLVE</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetMaze}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-bold text-xs sm:text-sm shadow-[0_3px_0_#92400E] active:translate-y-0.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>RESET</span>
            </button>

            <button
              type="button"
              onClick={() => handleGenerateNewMaze(mazeSize)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5C2E14] hover:bg-[#723A1A] text-amber-100 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Generate a fresh square maze"
            >
              <Shuffle className="w-4 h-4" aria-hidden="true" />
              <span>NEW MAZE</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors shrink-0 cursor-pointer"
              aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Playable Stage: Center Maze + Right Stack Panel */}
      <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-4">
        {/* Story / Status Line */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-emerald-50 px-1">
          <p className="text-xs sm:text-sm font-medium">
            Guide the spider from <strong>A (0,0)</strong> to the golden exit <strong>B ({mazeSize - 1},{mazeSize - 1})</strong>. Use{' '}
            <strong>PUSH</strong> to explore and <strong>POP</strong> to backtrack from dead ends.
          </p>
          {isVictory && (
            <button
              type="button"
              onClick={() => setShowVictoryModal(true)}
              className="self-start sm:self-auto px-3.5 py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 text-stone-950 font-display font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              CONGRATULATIONS! SPIDER IS FREE!
            </button>
          )}
        </div>

        {/* Two-Column Interactive Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Center-Left Large Square Maze */}
          <div className="lg:col-span-7 flex items-center justify-center">
            <MazeBoard
              grid={grid}
              stack={stack}
              unvisitedNeighborKeys={unvisitedNeighborKeys}
              isVictory={isVictory}
              isAutoSolving={isAutoSolving}
              isMoving={isMoving}
              isBacktracking={isBacktracking}
              onCellPushClick={(coord) => handlePushCell(coord)}
            />
          </div>

          {/* Right-Side Stack Panel */}
          <div className="lg:col-span-5">
            <StackPanel
              stack={stack}
              maxCapacity={mazeSize * mazeSize}
              canPush={unvisitedNeighbors.length > 0}
              canPop={stack.length > 1}
              isDeadEndHighlight={Boolean(currentCell?.isDeadEnd) || isAtDeadEnd}
              isAutoSolving={isAutoSolving}
              isVictory={isVictory}
              coachMessage={coachMessage}
              onPush={() => handlePushCell()}
              onPop={handlePop}
            />
          </div>
        </div>

        {/* Live Educational Metrics & Final Path Strip */}
        <StatsStrip
          stats={derivedStats}
          stack={stack}
          totalCells={mazeSize * mazeSize}
          isVictory={isVictory}
        />
      </main>

      {/* Modals */}
      <HowToPlayModal isOpen={showHowToPlay} onClose={() => setShowHowToPlay(false)} />
      <VictoryModal
        isOpen={showVictoryModal}
        stats={derivedStats}
        finalStack={stack}
        onPlayAgain={handleResetMaze}
        onNewMaze={() => handleGenerateNewMaze(mazeSize)}
        onInspectBoard={() => setShowVictoryModal(false)}
      />
    </div>
  );
}
