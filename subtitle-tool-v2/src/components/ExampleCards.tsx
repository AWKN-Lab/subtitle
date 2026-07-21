import "./ExampleCards.css";

export interface ExampleCase {
  id: string;
  name: string;
  description: string;
  icon: string;
  content: string;
  defaultSettings: {
    fontSize: number;
    color: string;
    backgroundColor: string;
    position: "top" | "bottom";
    maxLines: number;
    positionOffsetY: number;
    width: number;
  };
}

interface ExampleCardsProps {
  examples: ExampleCase[];
  onSelectExample: (example: ExampleCase) => void;
}

export function ExampleCards({ examples, onSelectExample }: ExampleCardsProps) {
  return (
    <div className="example-cards-container">
      <div className="example-cards-grid">
        {examples.map((example) => (
          <div
            key={example.id}
            className="example-card"
            onClick={() => onSelectExample(example)}
          >
            <div className="example-card-icon">{example.icon}</div>
            <div className="example-card-content">
              <h3 className="example-card-title">{example.name}</h3>
              <p className="example-card-desc">{example.description}</p>
            </div>
            <div className="example-card-arrow">→</div>
          </div>
        ))}
      </div>
    </div>
  );
}