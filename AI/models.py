import torch
import torch.nn as nn
import torch.nn.functional as F

class CheckersValueNet(nn.Module):
    def __init__(self):
        super().__init__()
        # 2 channels: one for my pieces, one for opponent's
        self.conv1 = nn.Conv2d(2, 64, kernel_size=3, padding=1)
        self.conv2 = nn.Conv2d(64, 128, kernel_size=3, padding=1)
        self.conv3 = nn.Conv2d(128, 64, kernel_size=3, padding=1)
        
        self.fc1 = nn.Linear(64 * 8 * 8, 256)
        self.fc_value = nn.Linear(256, 1) # Final board score

    def forward(self, x):
        # x shape: [batch, 2, 8, 8]
        x = F.relu(self.conv1(x))
        x = F.relu(self.conv2(x))
        x = F.relu(self.conv3(x))
        x = x.view(-1, 64 * 8 * 8)
        x = F.relu(self.fc1(x))
        return torch.tanh(self.fc_value(x)) # Output between -1 (Loss) and 1 (Win)
    