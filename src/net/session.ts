import { joinRoom } from 'trystero';
import type { MessageAction, Room } from 'trystero';
import { electHost } from './election.ts';
import { buildTrysteroConfig, NET_CONFIG } from './config.ts';
import type { NetAssign, NetChat, NetInput, NetInvMove, NetSnapshot, NetState, NetTextUp } from './messages.ts';
import type { InputState } from '../sim/protocol.ts';
import type { ReplicationMessage, ReplicationTransport } from './transport.ts';
import type { GossipMessage, GossipTransport } from '../world/gossip.ts';

const APP_ID = 'netinfantry-game';
const ROOM_ID = 'p2-match';

/** Public-key introduction, sent to all peers on join so ops/logs can be verified. */
export interface HelloMessage {
  fingerprint: string;
  publicJwk: JsonWebKey;
}

export interface MatchCallbacks {
  onHostChange?(hostId: string): void;
  onPeerJoin?(peerId: string): void;
  onPeerLeave?(peerId: string): void;
}

/**
 * A Trystero match room with host-authoritative star topology. `input` flows
 * client → host; `snapshot` flows host → all; `assign` grants a peer its
 * player slot. Host election is deterministic (smallest peer id), so all peers
 * agree on the host and can re-elect on disconnect. Also carries transport
 * adapters for P3 replication and P4 gossip.
 */
export class MatchSession {
  readonly selfId: string;
  private readonly room: Room;
  private readonly inputAction: MessageAction<NetInput>;
  private readonly snapshotAction: MessageAction<NetSnapshot>;
  private readonly assignAction: MessageAction<NetAssign>;
  private readonly helloAction: MessageAction<HelloMessage>;
  private readonly replAction: MessageAction<ReplicationMessage>;
  private readonly gossipAction: MessageAction<GossipMessage>;
  private readonly stateAction: MessageAction<NetState>;
  private readonly textAction: MessageAction<NetTextUp>;
  private readonly chatAction: MessageAction<NetChat>;
  private readonly invAction: MessageAction<NetInvMove>;
  private readonly peers = new Set<string>();
  private readonly callbacks: MatchCallbacks;
  private hostValue: string;

  private constructor(
    room: Room,
    selfId: string,
    inputAction: MessageAction<NetInput>,
    snapshotAction: MessageAction<NetSnapshot>,
    assignAction: MessageAction<NetAssign>,
    helloAction: MessageAction<HelloMessage>,
    replAction: MessageAction<ReplicationMessage>,
    gossipAction: MessageAction<GossipMessage>,
    stateAction: MessageAction<NetState>,
    textAction: MessageAction<NetTextUp>,
    chatAction: MessageAction<NetChat>,
    invAction: MessageAction<NetInvMove>,
    callbacks: MatchCallbacks,
  ) {
    this.room = room;
    this.selfId = selfId;
    this.inputAction = inputAction;
    this.snapshotAction = snapshotAction;
    this.assignAction = assignAction;
    this.helloAction = helloAction;
    this.replAction = replAction;
    this.gossipAction = gossipAction;
    this.stateAction = stateAction;
    this.textAction = textAction;
    this.chatAction = chatAction;
    this.invAction = invAction;
    this.callbacks = callbacks;
    this.hostValue = selfId;

    room.onPeerJoin(({ peerId }) => {
      this.peers.add(peerId);
      this.recomputeHost();
      callbacks.onPeerJoin?.(peerId);
    });
    room.onPeerLeave(({ peerId }) => {
      this.peers.delete(peerId);
      this.recomputeHost();
      callbacks.onPeerLeave?.(peerId);
    });

    for (const id of Object.keys(room.getPeers())) this.peers.add(id);
    this.recomputeHost();
  }

  static async join(code: string, callbacks: MatchCallbacks = {}): Promise<MatchSession> {
    // Free STUN always; TURN only when a free-quota deployment is configured
    // (see NET_CONFIG). Peers that can't hole-punch simply stay offline/local.
    const { rtcConfig, turnConfig } = buildTrysteroConfig(NET_CONFIG);
    const room = joinRoom({ appId: APP_ID, password: code, rtcConfig, turnConfig }, ROOM_ID);
    await room.ready;
    const self = await room.getSelf();
    return new MatchSession(
      room,
      self.peerId,
      room.makeAction<NetInput>('input'),
      room.makeAction<NetSnapshot>('snapshot'),
      room.makeAction<NetAssign>('assign'),
      room.makeAction<HelloMessage>('hello'),
      room.makeAction<ReplicationMessage>('repl' as never),
      room.makeAction<GossipMessage>('gossip' as never),
      room.makeAction<NetState>('state'),
      room.makeAction<NetTextUp>('text'),
      room.makeAction<NetChat>('chat'),
      room.makeAction<NetInvMove>('inv'),
      callbacks,
    );
  }

  get hostId(): string {
    return this.hostValue;
  }

  get isHost(): boolean {
    return this.hostValue === this.selfId;
  }

  get peerIds(): string[] {
    return [...this.peers];
  }

  sendInput(playerId: number, input: InputState): void {
    void this.inputAction.send({ k: 'in', playerId, input }, { target: this.hostValue });
  }

  broadcastSnapshot(snap: NetSnapshot): void {
    void this.snapshotAction.send(snap);
  }

  assignSlot(peerId: string, playerId: number): void {
    void this.assignAction.send({ k: 'asgn', playerId }, { target: peerId });
  }

  /** Broadcast the authoritative world state (heartbeat + migration handoff). */
  broadcastState(state: NetState): void {
    void this.stateAction.send(state);
  }

  onState(handler: (peerId: string, state: NetState) => void): void {
    this.stateAction.onMessage((data, context) => handler(context.peerId, data));
  }

  broadcastHello(hello: HelloMessage): void {
    void this.helloAction.send(hello);
  }

  onHello(handler: (peerId: string, hello: HelloMessage) => void): void {
    this.helloAction.onMessage((data, context) => handler(context.peerId, data));
  }

  onInput(handler: (peerId: string, playerId: number, input: InputState) => void): void {
    this.inputAction.onMessage((data, context) => handler(context.peerId, data.playerId, data.input));
  }

  onSnapshot(handler: (snap: NetSnapshot) => void): void {
    this.snapshotAction.onMessage((data) => handler(data));
  }

  onAssign(handler: (playerId: number) => void): void {
    this.assignAction.onMessage((data) => handler(data.playerId));
  }

  /** Client → host: a Text chat line. */
  sendText(up: NetTextUp): void {
    void this.textAction.send(up, { target: this.hostValue });
  }

  onText(handler: (peerId: string, up: NetTextUp) => void): void {
    this.textAction.onMessage((data, context) => handler(context.peerId, data));
  }

  /** Host → peers: a stamped chat line (broadcast, or to one peer via `target`). */
  broadcastChat(chat: NetChat, target?: string): void {
    void this.chatAction.send(chat, target ? { target } : undefined);
  }

  onChat(handler: (chat: NetChat) => void): void {
    this.chatAction.onMessage((data) => handler(data));
  }

  /** Client → host: inventory item move (IM drag & drop). */
  sendInvMove(up: NetInvMove): void {
    void this.invAction.send(up, { target: this.hostValue });
  }

  onInvMove(handler: (peerId: string, up: NetInvMove) => void): void {
    this.invAction.onMessage((data, context) => handler(context.peerId, data));
  }

  /** P3: transport adapter over the room's `repl` action. */
  replicationTransport(): ReplicationTransport {
    const action = this.replAction;
    return {
      send: async (peerId, message) => {
        await action.send(message, { target: peerId });
      },
      onMessage: (handler) => {
        action.onMessage((data, context) => handler(context.peerId, data));
      },
    };
  }

  /** P4: transport adapter over the room's `gossip` action. */
  gossipTransport(): GossipTransport {
    const action = this.gossipAction;
    return {
      send: async (peerId, message) => {
        await action.send(message, { target: peerId });
      },
      onMessage: (handler) => {
        action.onMessage((data, context) => handler(context.peerId, data));
      },
    };
  }

  async leave(): Promise<void> {
    await this.room.leave();
  }

  private recomputeHost(): void {
    const host = electHost(this.selfId, [...this.peers]);
    if (host !== this.hostValue) {
      this.hostValue = host;
      this.callbacks.onHostChange?.(host);
    }
  }
}
