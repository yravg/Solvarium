import { useState } from 'react';
import { Collapse } from './Collapse';
import { Stream } from './Stream';

/**
 * Workflow Scenario 1: Task Expansion with Smooth Animation
 */
export function TaskExpansionScenario() {
  const [expanded, setExpanded] = useState(false);
  
  return (
    <div className="workflow-scenario">
      <button onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Collapse Task' : 'Expand Task Details'}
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

/**
 * Workflow Scenario 2: Progress Update with Animated Feedback
 */
export function ProgressUpdateScenario() {
  const [progress, setProgress] = useState(0);
  
  const handleProgressUpdate = () => {
    if (progress < 100) {
      setProgress(progress + 10);
    }
  };
  
  return (
    <div className="workflow-scenario">
      <div className="progress-container">
        <div className="progress-bar" style={{ width: `${progress}%` }}></div>
        <span className="progress-text">{progress}%</span>
      </div>
      <button onClick={handleProgressUpdate}>Update Progress</button>
    </div>
  );
}

/**
 * Workflow Scenario 3: Notification System with Motion Cues
 */
export function NotificationScenario() {
  const [notifications, setNotifications] = useState([
    { id: 1, message: 'Task completed successfully', type: 'success' },
    { id: 2, message: 'New comment on your task', type: 'info' }
  ]);
  
  const addNotification = () => {
    const newNotification = {
      id: notifications.length + 1,
      message: `New notification ${notifications.length + 1}`,
      type: 'info'
    };
    setNotifications([newNotification, ...notifications]);
  };
  
  return (
    <div className="workflow-scenario">
      <div className="notifications-container">
        {notifications.map((notification) => (
          <div key={notification.id} className={`notification ${notification.type}`}>
            {notification.message}
          </div>
        ))}
      </div>
      <button onClick={addNotification}>Add Notification</button>
    </div>
  );
}

/**
 * Workflow Scenario 4: Data Visualization with Animated Charts
 */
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
      <div className="chart-container">
        {data.map((item) => (
          <div key={item.id} className="chart-bar" style={{ height: `${item.value}%` }}>
            <span className="bar-value">{item.value}</span>
          </div>
        ))}
      </div>
      <button onClick={updateData}>Update Data</button>
    </div>
  );
}

/**
 * Workflow Scenario 5: Drag and Drop with Smooth Transitions
 */
export function DragDropScenario() {
  const [items, setItems] = useState([
    { id: 1, text: 'Task 1' },
    { id: 2, text: 'Task 2' },
    { id: 3, text: 'Task 3' }
  ]);
  
  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.setData('text/plain', index.toString());
  };
  
  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const sourceIndex = parseInt(e.dataTransfer.getData('text/plain'));
    const newItems = [...items];
    const [movedItem] = newItems.splice(sourceIndex, 1);
    newItems.splice(targetIndex, 0, movedItem);
    setItems(newItems);
  };
  
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  
  return (
    <div className="workflow-scenario">
      <div className="drag-drop-container">
        {items.map((item, index) => (
          <div
            key={item.id}
            draggable
            onDragStart={(e) => handleDragStart(e, index)}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, index)}
            className="drag-item"
          >
            {item.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Workflow Scenario 6: Text Streaming for Real-time Updates
 */
export function TextStreamingScenario() {
  const [text, setText] = useState('');
  const [count, setCount] = useState(0);
  
  const sampleText = "This is a real-time streaming text example that demonstrates how animated text can provide feedback to users during long-running operations.";
  
  const handleStreamText = () => {
    if (count < sampleText.split(' ').length) {
      setCount(count + 1);
    } else {
      // Reset after completion
      setCount(0);
      setText('');
    }
  };
  
  return (
    <div className="workflow-scenario">
      <div className="stream-container">
        <Stream text={sampleText} count={count} />
      </div>
      <button onClick={handleStreamText}>Stream Text</button>
    </div>
  );
}