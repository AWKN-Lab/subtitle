import React from 'react';

interface MirrorItem {
  title: string;
  sub_title: string;
  [key: string]: unknown;
}

interface DockerMirrorMarketProps {
  mirrorList: MirrorItem[];
  onDeploy?: (index: number) => void;
}

const DockerMirrorMarket: React.FC<DockerMirrorMarketProps> = ({ mirrorList, onDeploy }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
      {mirrorList.map((item, index) => (
        <div
          key={index}
          className="border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow"
        >
          <div className="p-4 bg-gradient-to-br from-purple-50 to-white">
            <div className="text-lg font-semibold text-gray-800">{item.title}</div>
            <div className="text-sm text-gray-500 mt-1">{item.sub_title}</div>
          </div>
          <div
            className="px-4 py-2 text-center text-purple-600 text-sm font-medium cursor-pointer hover:bg-purple-50 transition-colors border-t border-gray-100"
            onClick={() => onDeploy?.(index)}
          >
            前往部署 &gt;&gt;&gt;
          </div>
        </div>
      ))}
    </div>
  );
};

export default DockerMirrorMarket;
