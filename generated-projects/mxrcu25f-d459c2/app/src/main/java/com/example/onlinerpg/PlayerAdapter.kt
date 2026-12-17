package com.example.onlinerpg

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView
import com.example.onlinerpg.databinding.ItemPlayerBinding

class PlayerAdapter(
    private var players: List<Player>,
    private val onAttack: (Player) -> Unit,
    private val selfId: String
) : RecyclerView.Adapter<PlayerAdapter.PlayerViewHolder>() {

    inner class PlayerViewHolder(val binding: ItemPlayerBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): PlayerViewHolder {
        val binding = ItemPlayerBinding.inflate(LayoutInflater.from(parent.context), parent, false)
        return PlayerViewHolder(binding)
    }

    override fun onBindViewHolder(holder: PlayerViewHolder, position: Int) {
        val player = players[position]
        holder.binding.tvName.text = player.name
        holder.binding.tvHp.text = "HP:${player.hp}"
        holder.binding.btnAttack.isEnabled = player.id != selfId && player.hp > 0
        holder.binding.btnAttack.setOnClickListener { onAttack(player) }
    }

    override fun getItemCount(): Int = players.size

    fun updateList(newPlayers: List<Player>) {
        players = newPlayers
        notifyDataSetChanged()
    }
}
