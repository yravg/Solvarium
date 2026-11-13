import { useState } from 'react';
import type { DragEvent } from 'react';
import { Collapse } from './Collapse';
import { Stream } from './Stream';

export function TaskExpansionScenario() {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="workflow-scenario">
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Collapse task' : 'Expand task details'}
      </button>
      <Collapse open={expanded} reveal="clip" className="task-details">
        <div className="task-content">
          <p>Task description: Structural foundation and reinforcement checks.</p>
          <p>Assigned: Lead Structural Engineer, Project Controls</p>
          <p>Due date: 2026-12-15</p>
        </div>
      </Collapse>
    </div>
  );
}

export function ProgressUpdateScenario() {
  const [progress, setProgress] = useState(0);

  const handleProgressUpdate = () => {
    if (progress < 100) setProgress(progress + 10);
  };

  return (
    <div className="workflow-scenario">
      <div className="progress-container" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Task progress">
        <div className="progress-bar" style={{ width: `${progress}%` }} />
        <span className="progress-text">{progress}%</span>
      </div>
      <button type="button" onClick={handleProgressUpdate}>Update progress</button>
    </div>
  );
}

export function NotificationScenario() {
  const [notifications, setNotifications] = useState([
    { id: 1, message: 'Task completed successfully', type: 'success' },
    { id: 2, message: 'New comment on your task', type: 'info' }
  ]);

  const addNotification = () => {
    const next = notifications.length + 1;
    setNotifications([{ id: next, message: `Schedule comment ${next}`, type: 'info' }, ...notifications]);
  };

  return (
    <div className="workflow-scenario">
      <div className="notifications-container">
        {notifications.map((notification) => (
          <div key={notification.id} className={`notification ${notification.type}`} role="status">
            {notification.message}
          </div>
        ))}
      </div>
      <button type="button" onClick={addNotification}>Add notification</button>
    </div>
  );
}

export function DataVisualizationScenario() {
  const [data, setData] = useState([
    { id: 'm1', label: 'W1', value: 25 },
    { id: 'm2', label: 'W2', value: 45 },
    { id: 'm3', label: 'W3', value: 30 },
    { id: 'm4', label: 'W4', value: 65 },
    { id: 'm5', label: 'W5', value: 80 }
  ]);

  const updateData = () => {
    setData(prev => prev.map((item, idx) => ({
      ...item,
      value: Math.min(100, item.value + ((idx * 7 + 11) % 20))
    })));
  };

  return (
    <div className="workflow-scenario">
      <div className="chart-container" role="img" aria-label="Weekly progress bars">
        {data.map((item) => (
          <div key={item.id} className="chart-bar" style={{ height: `${item.value}%` }} title={`${item.label}: ${item.value}`}>
            <span className="bar-value">{item.value}</span>
          </div>
        ))}
      </div>
      <button type="button" onClick={updateData}>Update chart</button>
    </div>
  );
}

export function DragDropScenario() {
  const [items, setItems] = useState([
    { id: 1, text: 'Foundation pour' },
    { id: 2, text: 'Steel erection' },
    { id: 3, text: 'Envelope close-in' }
  ]);

  const handleDragStart = (e: DragEvent, index: number) => {
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDrop = (e: DragEvent, targetIndex: number) => {
    e.preventDefault();
    const sourceIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);
    if (!Number.isFinite(sourceIndex) || sourceIndex === targetIndex) return;
    const next = [...items];
    const [movedItem] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, movedItem);
    setItems(next);
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
  };

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [movedItem] = next.splice(index, 1);
    next.splice(target, 0, movedItem);
    setItems(next);
  };

  return (
    <div className="workflow-scenario">
      <ol className="drag-drop-container">
        {items.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              draggable
              onDragStart={(e) => handleDragStart(e, index)}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, index)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') { e.preventDefault(); move(index, -1); }
                if (e.key === 'ArrowDown') { e.preventDefault(); move(index, 1); }
              }}
              className="drag-item"
              aria-label={`${item.text}. Drag or use arrow keys to reorder.`}
            >
              {item.text}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TextStreamingScenario() {
  const [count, setCount] = useState(0);
  const sampleText = 'CPM finished. Critical path is piling, then slab, then steel. Finish moved three working days.';

  const handleStreamText = () => {
    const words = sampleText.split(' ').length;
    setCount(count < words ? count + 1 : 0);
  };

  return (
    <div className="workflow-scenario">
      <div className="stream-container">
        <Stream text={sampleText} count={count} />
      </div>
      <button type="button" onClick={handleStreamText}>Stream schedule note</button>
    </div>
  );
}
